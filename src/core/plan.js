// The setup questions, and the plan built from the answers.
//
// Anyone can use the app, but nobody needs all of it. A few questions on
// first run decide which tools come first, which overlay widgets are on and
// what the "Next up" list says. Answers can be changed any time; the plan is
// rebuilt from them, plus whatever the save file shows.

export const QUESTIONS = [
  {
    id: 'stage', type: 'one', title: 'Where are you in the game?',
    options: [
      { id: 'start', label: 'Just started', hint: 'Under level 20' },
      { id: 'mid', label: 'Mid game', hint: 'Level 20 to 45, doing towers' },
      { id: 'late', label: 'Late game', hint: 'Level 45 to 65' },
      { id: 'end', label: 'Endgame', hint: 'Level 65+, story done, min-maxing' },
    ],
  },
  {
    id: 'goals', type: 'rank', max: 3, title: 'What do you want to do most?',
    hint: 'Pick up to 3, in order. Your first pick shapes the most.',
    options: [
      { id: 'story', label: 'Beat the towers and the story' },
      { id: 'base', label: 'Build an efficient base' },
      { id: 'breed', label: 'Breed perfect pals' },
      { id: 'bosses', label: 'Beat raids, alphas and hard bosses' },
      { id: 'paldeck', label: 'Catch every pal' },
      { id: 'explore', label: 'Explore and unlock the map' },
    ],
  },
  {
    id: 'mode', type: 'one', title: 'How do you play?',
    options: [
      { id: 'solo', label: 'Solo' },
      { id: 'host', label: 'Co-op, I host the world' },
      { id: 'guest', label: 'Co-op, a friend hosts' },
      { id: 'server', label: 'Dedicated server' },
    ],
  },
  {
    id: 'platform', type: 'one', title: 'Which version of Palworld?',
    options: [
      { id: 'steam', label: 'Steam' },
      { id: 'xbox', label: 'Xbox app / Game Pass on PC' },
      { id: 'other', label: 'Something else' },
    ],
  },
  {
    id: 'hard', type: 'one', title: 'Are you playing on Hard?',
    options: [
      { id: 'no', label: 'No' },
      { id: 'yes', label: 'Yes', hint: 'Element matchups matter a lot more' },
    ],
  },
  {
    id: 'mods', type: 'one', title: 'Are you OK installing a small mod?',
    hint: 'Only needed for the live minimap. Everything else works without it.',
    options: [
      { id: 'yes', label: 'Yes' },
      { id: 'unsure', label: 'Not sure yet' },
      { id: 'no', label: 'No mods' },
    ],
  },
  {
    id: 'overlay', type: 'one', title: 'How much should the overlay show?',
    options: [
      { id: 'minimal', label: 'Minimal', hint: 'Search only, nothing on screen until you ask' },
      { id: 'balanced', label: 'Balanced', hint: 'Search plus a small "Next up" list' },
      { id: 'full', label: 'Everything', hint: 'Search, Next up and the minimap' },
    ],
  },
  {
    id: 'mains', type: 'pals', max: 6, optional: true, title: 'Which pals do you use most?',
    hint: 'Optional. Your fighters and key workers, so tips can be about them.',
  },
];

export const DEFAULT_ANSWERS = { stage: 'mid', goals: ['story'], mode: 'solo', platform: 'steam', hard: 'no', mods: 'unsure', overlay: 'balanced', mains: [] };

// The tools, with what each is for. The plan orders them.
export const MODULES = {
  plan: { title: 'Your plan', icon: '◎' },
  pals: { title: 'Pals', icon: '◈' },
  breeding: { title: 'Breeding', icon: '❖' },
  mypals: { title: 'My pals', icon: '▤' },
  map: { title: 'Map', icon: '⌖' },
  bosses: { title: 'Bosses', icon: '✦' },
  settings: { title: 'Settings', icon: '⚙' },
};

const GOAL_MODULES = {
  story: ['map', 'bosses', 'pals'],
  base: ['pals', 'mypals', 'breeding'],
  breed: ['breeding', 'mypals', 'pals'],
  bosses: ['bosses', 'map', 'mypals'],
  paldeck: ['mypals', 'map', 'pals'],
  explore: ['map', 'pals'],
};

// The worker passives worth chasing, best first. Ids from the game data.
// Remarkable Craftsmanship, Artisan, Workaholic, Work Slave
export const WORKER_PASSIVES = ['CraftSpeed_up3', 'CraftSpeed_up2', 'PAL_Sanity_Down_2', 'PAL_CorporateSlave'];
// Demon God, Ferocious, Musclehead, Legend
export const FIGHTER_PASSIVES = ['PAL_ALLAttack_up3', 'PAL_ALLAttack_up2', 'Noukin', 'Legend'];

// profile: answers + facts from the save, when loaded:
//   save = { level, owned: [{species, passives}], speciesOwned: Set }
export function buildPlan(answers, save = null, game = null) {
  const a = { ...DEFAULT_ANSWERS, ...answers };
  const goals = a.goals?.length ? a.goals : ['story'];
  const late = a.stage === 'late' || a.stage === 'end';
  const steps = [];
  const add = (id, title, detail, module, extra = {}) => steps.push({ id, title, detail, module, ...extra });

  // ---- module order: goals in the order picked, then the rest
  const order = ['plan'];
  for (const g of goals) for (const m of GOAL_MODULES[g] || []) if (!order.includes(m)) order.push(m);
  for (const m of Object.keys(MODULES)) if (!order.includes(m) && m !== 'settings') order.push(m);
  order.push('settings');

  // ---- the save, the thing most tools get better with
  const saveHelp = {
    solo: 'Load your save in My pals. The app finds it in your Steam save folder.',
    host: 'Load your save in My pals. As the host, the whole world is on your PC.',
    guest: "Your friend's PC has the world save. Ask them to send the world folder (it has Level.sav), or load what you have.",
    server: 'Copy the world folder from the server (Pal/Saved/SaveGames/0/<id>) and load it in My pals.',
  }[a.mode];
  if (!save) {
    add('load-save', 'Load your save', saveHelp + (a.platform === 'xbox' ? ' Xbox app saves use another format: copy them out with a save converter first.' : ''), 'mypals', { priority: goals.some((g) => ['base', 'breed', 'paldeck'].includes(g)) ? 0 : 2 });
  }

  // ---- per goal
  for (const [rank, g] of goals.entries()) {
    const pr = rank; // first goal first
    if (g === 'story') {
      add('towers', 'Plan your next tower', 'Open Bosses to see each tower boss, what beats it, and which of your pals fit.', 'bosses', { priority: pr });
      add('fast-travel', 'Unlock fast travel on the way', 'The Map shows every fast travel point. Search a place name with the overlay to see where it is.', 'map', { priority: pr + 1 });
    }
    if (g === 'base') {
      add('workers', 'Find the best worker for each job', 'In Pals, filter by a job like Mining or Kindling and sort by level.', 'pals', { priority: pr });
      if (late) add('worker-passives', 'Breed work speed passives', 'Aim for Remarkable Craftsmanship, Artisan and Workaholic on your main workers (Work Slave is faster but hurts their attack). Set them as the goal in Breeding.', 'breeding', { priority: pr, preset: { passives: WORKER_PASSIVES.slice(0, 3) } });
    }
    if (g === 'breed') {
      add('pick-target', 'Pick a pal and the passives you want', 'Breeding works out which of your pals to pair, and how many eggs it should take.', 'breeding', { priority: pr });
      add('routes', 'Find a route to a pal you do not have', 'Breeding > Routes: start from any pal and see the partners that get you there.', 'breeding', { priority: pr + 1 });
    }
    if (g === 'bosses') {
      add('counters', 'Check counters before a fight', `Search a boss with ${'Left Alt + K'} in game. The card shows what beats it.`, 'bosses', { priority: pr });
      if (late) add('alphas', 'Hunt alphas near you', 'The Map lists alpha spawns with their level. Filter by pal to find a specific one.', 'map', { priority: pr + 1 });
    }
    if (g === 'paldeck') {
      add('missing', save ? 'See which pals you are missing' : 'Load your save to see which pals you are missing', 'My pals lists the species you have not caught yet, with where alphas of them spawn.', 'mypals', { priority: pr });
    }
    if (g === 'explore') {
      add('map', 'Use the map to plan routes', 'Fast travel points, towers, dungeons and alpha spawns, with in-game coordinates.', 'map', { priority: pr });
    }
  }

  if (a.hard === 'yes') {
    add('hard-mode', 'On Hard, bring the right element', 'Bosses take much less damage from elements that are not their weakness. Pin the counter card before every boss.', 'bosses', { priority: 0 });
  }

  // ---- your pals, when you told us about them
  if (game && a.mains?.length) {
    for (const id of a.mains.slice(0, 3)) {
      const p = game.pal(id);
      if (!p) continue;
      const isWorker = Object.values(p.work).some((v) => v >= 3);
      add(`main-${p.id}`, `Make ${p.name} better`, isWorker
        ? `${p.name} is a strong worker. Work speed passives pay off the most on it.`
        : `${p.name} is ${p.elements.join('/')}. Breed it attack passives, and check which bosses it is good against.`,
      'breeding', { priority: 3, preset: { target: p.id, passives: isWorker ? WORKER_PASSIVES.slice(0, 3) : FIGHTER_PASSIVES.slice(0, 3) } });
    }
  }

  // ---- what the save shows
  if (save && game) {
    const owned = new Set(save.owned.map((o) => o.species));
    const catchable = game.pals.filter((p) => p.wild && !p.variant);
    const missing = catchable.filter((p) => !owned.has(p.id));
    if (goals.includes('paldeck') && missing.length) {
      add('missing-count', `${missing.length} catchable pals left`, `Closest to your level first: ${missing.sort((x, y) => x.wild[0] - y.wild[0]).slice(0, 5).map((p) => p.name).join(', ')}.`, 'mypals', { priority: 1 });
    }
  }

  // ---- live mode
  if (a.mods === 'yes' || a.overlay === 'full') {
    add('live', 'Turn on the live minimap', 'Install the Palstar Bridge mod from Settings. Then the minimap follows you in game.', 'settings', { priority: a.overlay === 'full' ? 1 : 4 });
  }

  add('hotkeys', 'Learn the two hotkeys', 'Left Alt + K searches anything from inside the game. Left Alt + C opens this window.', 'settings', { priority: 5 });

  steps.sort((x, y) => (x.priority ?? 9) - (y.priority ?? 9));
  const seen = new Set();
  const unique = steps.filter((s) => (seen.has(s.id) ? false : seen.add(s.id)));

  const widgets = {
    search: true,
    nextUp: a.overlay !== 'minimal',
    minimap: a.overlay === 'full' || (a.overlay === 'balanced' && a.mods === 'yes'),
    counters: a.hard === 'yes' || goals.includes('bosses'),
  };

  return { order, steps: unique, widgets, answers: a };
}
