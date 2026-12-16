// The eight whole-product journeys on the disposable `sdkdue-qa-journeys` stack. QA_JOURNEYS picks
// journeys ("1,4"); empty runs all. Each journey runs in every VARIANT, then its cross-variant screenshots.
import { VARIANTS } from './journey-kit.mjs';

const ALL = ['1', '2', '3', '4', '5', '6', '7', '8'];

export async function journeys({ browser, errors, dir, run }) {
  const picked = (process.env.QA_JOURNEYS || ALL.join(',')).split(',').map(value => value.trim()).filter(Boolean);
  for (const n of picked) {
    if (!ALL.includes(n)) throw new Error(`Unknown journey ${n}`);
    const module = await import(`./journey-${n}.mjs`);
    for (const variant of VARIANTS) await run(`journey-${n}-${variant.name}`, () => module.journey({ browser, errors, dir, variant }));
    if (module.cross) await run(`journey-${n}-cross`, () => module.cross({ browser, errors, dir }));
  }
}
