// Your plan: the "Next up" list from your answers and save, the tools in
// the order that fits you, and a way to tell us what to build next.
import { h, clear } from '../../shared/ui.js';
import { MODULES, QUESTIONS } from '../../../core/plan.js';

const REPO = 'https://github.com/Muzell0/Palstar';
const IDEAS = [
  ['missions', 'Step-by-step mission guides'],
  ['habitats', 'Where every pal lives (habitat maps)'],
  ['base', 'Base planner: who works where'],
  ['xbox', 'Xbox app / Game Pass save support'],
  ['raids', 'Raid prep checklists'],
  ['items', 'Item and crafting lookup'],
];

export function render(state, root, _preset, { go }) {
  const draw = () => {
    clear(root);
    const plan = state.plan();
    const done = new Set(state.settings.done);
    const a = plan.answers;
    const goalNames = (a.goals || []).map((g) => QUESTIONS.find((q) => q.id === 'goals').options.find((o) => o.id === g)?.label).filter(Boolean);
    const me = state.world?.players?.[0];

    root.append(
      h('div', { class: 'hello' },
        h('div', {},
          h('h1', {}, me ? `Hey ${me.name}` : 'Your plan'),
          h('p', { class: 'lead' }, goalNames.length ? `Built around: ${goalNames.join(' → ')}.` : 'Built from your answers.', state.world ? ` Using your save (${state.world.pals.length} pals).` : ' Load your save to make it sharper.')),
        h('button', { onclick: () => go('onboarding') }, 'Change answers')),

      h('h2', {}, 'Next up'),
      h('div', { class: 'steps' }, plan.steps.map((s) => {
        const isDone = done.has(s.id);
        return h('div', { class: `step${isDone ? ' done' : ''}` },
          h('button', { class: 'tick', title: isDone ? 'Mark as not done' : 'Mark as done', onclick: async () => {
            const next = isDone ? state.settings.done.filter((x) => x !== s.id) : [...state.settings.done, s.id];
            await state.save({ done: next });
            state.api?.planChanged();
            draw();
          } }, isDone ? '✓' : ''),
          h('div', {}, h('div', { class: 't' }, s.title), h('div', { class: 'd' }, s.detail)),
          h('button', { onclick: () => go(s.module, s.preset || null) }, `Open ${MODULES[s.module]?.title || ''} →`));
      })),

      h('h2', {}, 'Your tools, in your order'),
      h('div', { class: 'grid cols3' }, plan.order.filter((m) => m !== 'plan').map((m, i) => h('div', { class: 'tool', onclick: () => go(m) },
        h('span', { class: 'n' }, i + 1), h('div', {}, h('div', {}, h('b', {}, MODULES[m].title)), h('div', { class: 'muted small' }, BLURB[m]))))),

      h('h2', {}, 'In game'),
      h('div', { class: 'panel' },
        h('div', { class: 'row' },
          widget('Quick Search', state.settings.hotkeys.search, true),
          widget('Next up list', state.settings.hotkeys.nextUp, effective(state, plan, 'nextUp')),
          widget('Minimap', state.settings.hotkeys.minimap, effective(state, plan, 'minimap'))),
        h('div', { class: 'muted small', style: { marginTop: '8px' } }, 'Turn widgets on or off in Settings. The minimap needs Live mode (the Palstar Bridge mod).')),

      vote(state),
    );
  };
  draw();
  return null;
}

const BLURB = {
  pals: 'Every pal: elements, work, stats, where alphas spawn',
  breeding: 'Passive planner, routes, and what two pals make',
  mypals: 'Your save: every pal you own, and what is missing',
  map: 'Fast travel, towers, alphas and dungeons',
  bosses: 'Tower and raid bosses, and what beats them',
  settings: 'Hotkeys, overlay, live mode, your answers',
};

function effective(state, plan, w) {
  return state.settings.widgets?.[w] ?? plan.widgets[w];
}

function widget(name, key, on) {
  return h('div', { class: 'tag-x', style: { opacity: on ? 1 : 0.5 } }, h('span', { class: `dot ${on ? 'live' : ''}` }), name, h('span', { class: 'kbd' }, key || ''));
}

// "What should we build next?" opens a pre-filled GitHub issue. No accounts,
// no tracking: the vote is the issue.
function vote(state) {
  const picked = new Set();
  const note = h('input', { type: 'text', placeholder: 'Anything else? (optional)', style: { width: '100%' } });
  const box = h('div', { class: 'vote' }, IDEAS.map(([id, label]) => h('label', {},
    h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? picked.add(label) : picked.delete(label)) }), label)));
  return h('div', {},
    h('h2', {}, 'Help shape Palstar'),
    h('div', { class: 'panel' },
      h('p', { class: 'muted', style: { marginTop: 0 } }, 'Pick what you would use most. It opens a short GitHub issue with your picks, so the most-wanted things get built first.'),
      box, h('div', { style: { margin: '10px 0' } }, note),
      h('button', { class: 'primary', onclick: () => {
        const a = state.settings.answers;
        const body = [
          '**I would use most:**', ...[...picked].map((p) => `- ${p}`), '',
          note.value ? `**Also:** ${note.value}\n` : '',
          `<sub>Stage: ${a.stage || '?'} · goals: ${(a.goals || []).join(', ') || '?'} · plays: ${a.mode || '?'}</sub>`,
        ].join('\n');
        const url = `${REPO}/issues/new?template=vote.md&title=${encodeURIComponent(`Vote: ${[...picked].join(', ') || 'idea'}`)}&body=${encodeURIComponent(body)}`;
        state.api?.openExternal(url);
      } }, 'Send my picks')));
}
