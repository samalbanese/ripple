import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MODEL_VERSION, PRESETS, runExperiment } from '../../src/simulation';
import { ATLAS_VERSION, createAtlasPlan, rankCell, runAtlasCell } from '../../src/simulation/atlas';

/**
 * RIPPLE promises: same scenario + same model version = same results.
 * These hashes pin the numbers each version produces. If a change moves them,
 * either the change is a bug, or it is a model change: bump MODEL_VERSION
 * (src/simulation/index.ts) or ATLAS_VERSION (src/simulation/atlas.ts),
 * record what changed in docs/MODEL.md or docs/ATLAS.md, and add the new hash here.
 */
const MODEL_FINGERPRINTS: Record<string, string> = {
  '1.0.0': 'bdae5c26163758d1',
};
const ATLAS_FINGERPRINTS: Record<string, string> = {
  '1.0.0/1.0.0': '650476eaa121f8dc',
};

function digest(value: unknown): string {
  const json = JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'number' && !Number.isInteger(item) ? Number(item.toPrecision(12)) : item,
  );
  return createHash('sha256').update(json).digest('hex').slice(0, 16);
}

function explain(kind: string, version: string, actual: string, known: string | undefined) {
  if (known === undefined)
    return `No ${kind} fingerprint recorded for version ${version}. After confirming the new results are intended, add '${version}': '${actual}'.`;
  return `${kind} results changed but the version is still ${version}. If this is a deliberate model change, bump the version, document it, and record '${actual}' for the new version. Otherwise the change altered results by accident.`;
}

describe('model version fingerprint', () => {
  it('matches the recorded results for this model version', () => {
    const results = PRESETS.map((preset) => runExperiment({ ...preset.scenario, trials: 8 }));
    const actual = digest(results);
    const known = MODEL_FINGERPRINTS[MODEL_VERSION];
    expect(actual, explain('Model', MODEL_VERSION, actual, known)).toBe(known);
  });

  it('matches the recorded atlas grid and decisions for this atlas version', () => {
    const plan = createAtlasPlan(PRESETS[0].scenario);
    const cells = [0, Math.floor(plan.totalCells / 2), plan.totalCells - 1].map((index) =>
      runAtlasCell(plan, index),
    );
    const actual = digest({
      axes: [plan.durations, plan.severities, plan.trialsPerCell],
      cells,
      ranks: cells.map((cell) => [rankCell(cell, 0.9), rankCell(cell, 0.97)]),
    });
    const key = `${MODEL_VERSION}/${ATLAS_VERSION}`;
    const known = ATLAS_FINGERPRINTS[key];
    expect(actual, explain('Atlas', key, actual, known)).toBe(known);
  });
});
