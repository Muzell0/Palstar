// First run (and "Retake setup"): a few questions, one per screen.
import { h, clear, avatar } from '../../shared/ui.js';
import { QUESTIONS, DEFAULT_ANSWERS, buildPlan } from '../../../core/plan.js';
import { palPicker } from '../widgets.js';

export function render(state, root, _preset, { go }) {
  const answers = { ...DEFAULT_ANSWERS, ...state.settings.answers, goals: [...(state.settings.answers.goals || [])], mains: [...(state.settings.answers.mains || [])] };
  let i = -1; // -1 = welcome

  const wrap = h('div', { class: 'ob' });
  root.append(wrap);

  function draw() {
    clear(wrap);
    if (i < 0) return welcome();
    if (i >= QUESTIONS.length) return finish();
    const q = QUESTIONS[i];
    wrap.append(
      h('div', { class: 'ob-progress' }, h('div', { style: { width: `${((i + 1) / (QUESTIONS.length + 1)) * 100}%` } })),
      h('div', { class: 'muted small' }, `Question ${i + 1} of ${QUESTIONS.length}`),
      h('h1', {}, q.title),
      q.hint ? h('p', { class: 'lead' }, q.hint) : null,
      body(q),
      h('div', { class: 'ob-nav' },
        h('button', { class: 'ghost', onclick: () => { i--; draw(); } }, '← Back'),
        h('button', { class: 'primary', disabled: !answered(q), onclick: () => { i++; draw(); } }, q.optional && !answered(q, true) ? 'Skip' : 'Next →')),
    );
  }

  function answered(q, strict = false) {
    const v = answers[q.id];
    if (q.type === 'rank' || q.type === 'pals') return q.optional && !strict ? true : v?.length > 0;
    return !!v;
  }

  function body(q) {
    if (q.type === 'one') {
      return h('div', { class: 'opts' }, q.options.map((o) => h('button', {
        class: `opt${answers[q.id] === o.id ? ' on' : ''}`,
        onclick: () => { answers[q.id] = o.id; i++; draw(); },
      }, h('span', { class: 'rank' }, answers[q.id] === o.id ? '✓' : ''), h('div', {}, h('div', {}, o.label), o.hint ? h('div', { class: 'hint' }, o.hint) : null))));
    }
    if (q.type === 'rank') {
      const list = answers[q.id];
      return h('div', { class: 'opts' }, q.options.map((o) => {
        const pos = list.indexOf(o.id);
        return h('button', {
          class: `opt${pos >= 0 ? ' on' : ''}`,
          onclick: () => {
            if (pos >= 0) list.splice(pos, 1);
            else if (list.length < q.max) list.push(o.id);
            draw();
          },
        }, h('span', { class: 'rank' }, pos >= 0 ? pos + 1 : ''), o.label);
      }));
    }
    if (q.type === 'pals') {
      const tags = h('div', { class: 'tags' });
      const drawTags = () => {
        clear(tags);
        for (const id of answers.mains) {
          const p = state.game.pal(id);
          tags.append(h('span', { class: 'tag-x' }, avatar(p, 20), p?.name || id, h('button', { onclick: () => { answers.mains = answers.mains.filter((x) => x !== id); drawTags(); } }, '×')));
        }
      };
      drawTags();
      const picker = palPicker(state, {
        placeholder: 'Type a pal, press Enter',
        onPick: (p) => {
          if (!answers.mains.includes(p.id) && answers.mains.length < q.max) answers.mains.push(p.id);
          drawTags();
          picker.querySelector('input').value = '';
          draw();
        },
      });
      return h('div', { style: { margin: '20px 0' } }, picker, tags);
    }
    return null;
  }

  function welcome() {
    wrap.append(
      h('div', { class: 'ob-progress' }, h('div', { style: { width: '4%' } })),
      h('h1', {}, 'Welcome to Palstar ✦'),
      h('p', { class: 'lead' }, 'A Palworld guide that sits over your game, and a planner that knows your save. Answer a few quick questions and it puts the tools you need first, and builds you a "Next up" list.'),
      h('div', { class: 'panel', style: { lineHeight: '1.7' } },
        h('div', {}, h('span', { class: 'kbd' }, state.settings.hotkeys.search || 'Alt+K'), ' search pals, bosses, passives and places without leaving the game'),
        h('div', {}, h('span', { class: 'kbd' }, state.settings.hotkeys.hub || 'Alt+C'), ' open this window'),
        h('div', { class: 'muted small', style: { marginTop: '8px' } }, 'Run Palworld in Borderless (Fullscreen Windowed) so the overlay can show on top.')),
      h('div', { class: 'ob-nav' }, h('span'), h('button', { class: 'primary', onclick: () => { i = 0; draw(); } }, "Let's go →")),
    );
  }

  async function finish() {
    const plan = buildPlan(answers, null, state.game);
    await state.save({ answers, onboarded: true, widgets: null });
    state.api?.planChanged();
    wrap.append(
      h('div', { class: 'ob-progress' }, h('div', { style: { width: '100%' } })),
      h('h1', {}, 'Your plan is ready'),
      h('p', { class: 'lead' }, `First up: ${plan.steps[0]?.title || 'explore the tools'}. You can change these answers any time in Settings.`),
      h('div', { class: 'ob-nav' }, h('button', { class: 'ghost', onclick: () => { i = QUESTIONS.length - 1; draw(); } }, '← Back'), h('button', { class: 'primary', onclick: () => go('plan') }, 'See my plan →')),
    );
  }

  draw();
}
