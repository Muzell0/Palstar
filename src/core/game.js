// The game data, indexed for lookups. Pure: give it the parsed JSON from
// data/ and it works the same in the main process, the windows and tests.

export function createGame({ pals, passives, breeding, places, bosses, meta }) {
  const palById = new Map(pals.map((p) => [p.id, p]));
  const palByLower = new Map(pals.map((p) => [p.id.toLowerCase(), p]));
  const passiveById = new Map(passives.map((s) => [s.id, s]));
  const passiveByName = new Map(passives.map((s) => [s.name.toLowerCase(), s]));

  return {
    pals,
    passives,
    breeding,
    places,
    bosses,
    meta,
    pal: (id) => palById.get(id) || palByLower.get(String(id).toLowerCase()) || null,
    passive: (id) => passiveById.get(id) || passiveByName.get(String(id).toLowerCase()) || null,
    palName: (id) => (palById.get(id) || palByLower.get(String(id).toLowerCase()))?.name || String(id),
    passiveName: (id) => passiveById.get(id)?.name || String(id),
  };
}
