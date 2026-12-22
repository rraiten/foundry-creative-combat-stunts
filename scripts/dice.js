// Reading dice out of the roll objects returned by the game systems

/** The number shown by one die result, or null. */
function faceOf(r) {
  const v = Number(r?.result ?? r?.value ?? r?.roll ?? r?.total ?? NaN);
  return Number.isFinite(v) ? v : null;
}

/** Prefer kept and not rerolled, then kept, then not discarded, then the first seen. */
function pickKept(results) {
  const isKept = (r) => r?.discarded !== true && r?.active !== false;
  const isRerolled = (r) => r?.rerolled === true || r?.isRerolled === true;
  const usable = results.filter(r => faceOf(r) != null);
  const pick = usable.find(r => isKept(r) && !isRerolled(r))
    ?? usable.find(isKept)
    ?? usable.find(r => r?.discarded !== true)
    ?? usable[0];
  return pick ? faceOf(pick) : null;
}

const d20Results = (terms) => (Array.isArray(terms) ? terms : [])
  .filter(t => Number(t?.faces) === 20)
  .flatMap(t => (Array.isArray(t.results) ? t.results : []));

/**
 * The d20 that counts, whether the roll was plain, kh/kl, rerolled or pooled.
 * Accepts a Roll or an object wrapping one in `roll`. Returns null if there is none.
 */
export function extractKeptD20(resultOrRoll) {
  const preset = Number(resultOrRoll?._ccsD20); // already worked out by an adapter
  if (Number.isFinite(preset) && preset !== 0) return preset;

  const roll = resultOrRoll?.roll ?? resultOrRoll;
  const direct = pickKept(d20Results(roll?.dice)) ?? pickKept(d20Results(roll?.terms));
  if (direct != null) return direct;

  // Fortune and misfortune often roll a pool of sub-rolls
  for (const term of Array.isArray(roll?.terms) ? roll.terms : []) {
    for (const sub of Array.isArray(term?.rolls) ? term.rolls : []) {
      const v = extractKeptD20({ roll: sub });
      if (v != null) return v;
    }
  }

  return pickKept(Array.isArray(roll?.d20s) ? roll.d20s : []);
}
