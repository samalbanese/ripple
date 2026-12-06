/**
 * Project rules that used to live as prose in AGENTS.md, CONTRIBUTING.md,
 * docs/CUSTOMIZING.md and the former docs/design-system.md. Each failure message says
 * what the rule protects, so the message is the documentation.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import approvedColors from './approved-colors.json';
import {
  BUFFER_DAYS,
  DETOUR_DAYS,
  DETOUR_FREIGHT,
  DIVERSIFIED_SHARES,
  PRESETS,
  RESPONSE_TIMING,
  ROUTES,
  SCENARIO_LIMITS,
  validateScenario,
} from '../../src/simulation';
import { MAX_SCENARIO_BYTES } from '../../src/lib/scenario';

const ROOT = resolve(__dirname, '../..');
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  '.review',
  'artifacts',
  'test-results',
  'playwright-report',
]);

function walk(dir: string, accept: (path: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path, accept));
    else if (accept(path)) out.push(path);
  }
  return out;
}
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const rel = (path: string) => relative(ROOT, path).replace(/\\/g, '/');
const isTest = (path: string) => /\.(test|e2e)\.tsx?$/.test(path);
const sourceFiles = (dir: string, ext: RegExp) =>
  walk(join(ROOT, dir), (path) => ext.test(path) && !isTest(path));

/** Collects `file:line  text` for every line matching a pattern. */
function offenders(
  files: string[],
  pattern: RegExp,
  allowLine: (line: string) => boolean = () => false,
) {
  const found: string[] = [];
  for (const file of files)
    read(file)
      .split('\n')
      .forEach((line, index) => {
        if (pattern.test(line) && !allowLine(line))
          found.push(`${rel(file)}:${index + 1}  ${line.trim()}`);
      });
  return found;
}

describe('the simulation stays pure and deterministic', () => {
  const files = sourceFiles('src/simulation', /\.ts$/);

  it('imports only its own modules', () => {
    const imports = offenders(files, /^\s*(import|export)\b.*\bfrom\s+['"](?!\.\/)/);
    expect(
      imports,
      'src/simulation must not depend on React, the browser, or packages. Keep it a pure function of the scenario.',
    ).toEqual([]);
  });

  it('reads no clock, global randomness, network, or browser state', () => {
    const banned =
      /\bMath\.random\b|\bDate\b|\bperformance\.|\bfetch\s*\(|\bXMLHttpRequest\b|\bwindow\.|\bdocument\.|\blocalStorage\b|\bsessionStorage\b|\bnavigator\.|\bcrypto\.|\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b/;
    expect(
      offenders(files, banned),
      'Simulation output must depend only on the scenario and seed. Use the seeded uniform() streams for randomness.',
    ).toEqual([]);
  });
});

describe('the app runs with no services, accounts, or tracking', () => {
  const app = [...sourceFiles('src', /\.(ts|tsx|css)$/), join(ROOT, 'index.html')];

  it('makes no runtime network calls', () => {
    const banned =
      /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|sendBeacon|navigator\.serviceWorker|import\.meta\.env\.VITE_/;
    expect(
      offenders(app, banned),
      'RIPPLE is a static app: no runtime APIs, analytics, or secrets.',
    ).toEqual([]);
  });

  it('loads every script, style, and font from the app itself', () => {
    const remoteAsset =
      /<script[^>]+src=["']https?:|<link[^>]+href=["']https?:[^>]*stylesheet|@import\s+(url\()?["']?https?:|url\(["']?https?:/;
    expect(
      offenders(app, remoteAsset),
      'Bundle assets locally (fonts come from @fontsource).',
    ).toEqual([]);
  });

  it('only links out to the project itself', () => {
    const urls = offenders(app, /https?:\/\//, (line) =>
      [...line.matchAll(/https?:\/\/([^/'"\s)>]+)/g)].every(([, host]) =>
        ['github.com', 'samalbanese.github.io', 'www.w3.org'].includes(host),
      ),
    );
    expect(
      urls,
      'Outbound links are navigation only. A new host here is usually a runtime dependency in disguise.',
    ).toEqual([]);
  });

  it('credits every runtime dependency in the third-party notices', () => {
    const pkg = JSON.parse(read(join(ROOT, 'package.json'))) as {
      dependencies: Record<string, string>;
    };
    const notices = read(join(ROOT, 'THIRD_PARTY_NOTICES.md'));
    const missing = Object.keys(pkg.dependencies).filter((name) => !notices.includes(name));
    expect(
      missing,
      'Distributed dependencies need their license notice in THIRD_PARTY_NOTICES.md (and public/THIRD_PARTY_NOTICES.txt).',
    ).toEqual([]);
  });
});

describe('styles follow the design system', () => {
  const css = sourceFiles('src', /\.css$/);
  const tsx = sourceFiles('src', /\.(tsx|ts)$/);

  it('sizes text only with the shared type scale', () => {
    expect(
      offenders(css, /font-size\s*:/, (line) =>
        /font-size\s*:\s*(var\(--|clamp\(var\(--|inherit)/.test(line),
      ),
      'Use the --type-* (or --map-*) variables from src/styles.css so text never drops below 12px.',
    ).toEqual([]);
  });

  it('uses only the two self-hosted typefaces', () => {
    const allowed =
      /font-family\s*:\s*(var\(--[\w-]+\)|'?Manrope'?|'IBM Plex Mono'|inherit)(\s*,\s*(sans-serif|monospace|system-ui))*\s*;/;
    expect(
      offenders(css, /font-family\s*:/, (line) => allowed.test(line)),
      'Type is Manrope for UI and IBM Plex Mono for data.',
    ).toEqual([]);
  });

  it('introduces no colors outside the approved set', () => {
    const approved = new Set(approvedColors);
    const used = new Set(
      [...css, ...tsx].flatMap((file) =>
        [...read(file).matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(([hex]) => hex.toLowerCase()),
      ),
    );
    const added = [...used].filter((hex) => !approved.has(hex));
    expect(
      added,
      'Reuse an existing palette color. If a new one is truly needed, add it to tests/rules/approved-colors.json in the same change so review sees it.',
    ).toEqual([]);
  });

  it('puts every table inside WideTable so phones get a scroll cue', () => {
    const bare = tsx
      .filter((file) => file.endsWith('.tsx'))
      .flatMap((file) => {
        const text = read(file);
        return [...text.matchAll(/<table\b/g)]
          .filter(({ index }) => {
            const before = text.slice(0, index);
            return before.lastIndexOf('<WideTable') <= before.lastIndexOf('</WideTable>');
          })
          .map(({ index }) => `${rel(file)}:${text.slice(0, index).split('\n').length}`);
      });
    expect(
      bare,
      'Wrap tables in <WideTable label="..."> (src/components/WideTable.tsx). On a 390px phone a wide table hides columns; WideTable says so and makes the table keyboard-scrollable.',
    ).toEqual([]);
  });
});

describe('copy stays honest and plain', () => {
  const ui = sourceFiles('src', /\.tsx$/);

  it('never presents the map animation as measured shipment positions', () => {
    const claims =
      /(real[- ]time|live|actual|measured|current|gps)\s+(shipment|cargo|container|vessel|truck|freight)?\s*(position|location|tracking)/i;
    expect(
      offenders(ui, claims),
      'Animated flow is illustrative. RIPPLE has no shipment data.',
    ).toEqual([]);
  });

  it('uses no em dashes in copy (a lone dash as an empty data cell is fine)', () => {
    const markdown = walk(ROOT, (path) => path.endsWith('.md'));
    const found = [
      ...offenders(ui, /—/, (line) => !line.replace(/(['"])—( \/ —)?\1/g, '').includes('—')),
      ...offenders(markdown, /—/),
    ];
    expect(found, 'Rewrite with a colon, comma, parentheses, or two sentences.').toEqual([]);
  });
});

describe('presets', () => {
  it('are valid scenarios with distinct disruptions and seeds', () => {
    for (const preset of PRESETS)
      expect(() => validateScenario(preset.scenario), preset.id).not.toThrow();
    const types = PRESETS.map((preset) => preset.scenario.disruption);
    expect(
      new Set(types).size,
      'The sidebar highlights presets by disruption type, so each type may appear once.',
    ).toBe(types.length);
    const seeds = PRESETS.map((preset) => preset.scenario.seed);
    expect(
      new Set(seeds).size,
      'Give each preset its own seed so presets do not share random draws.',
    ).toBe(seeds.length);
  });
});

describe('documentation matches the code', () => {
  const markdown = walk(ROOT, (path) => path.endsWith('.md'));

  it('has no broken relative links', () => {
    const broken: string[] = [];
    for (const file of markdown)
      for (const [, target] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(https?:|mailto:|#)/.test(target)) continue;
        const path = resolve(dirname(file), decodeURIComponent(target.split('#')[0]));
        if (!existsSync(path)) broken.push(`${rel(file)} -> ${target}`);
      }
    expect(broken).toEqual([]);
  });

  const words = [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
  ];
  const word = (n: number) => words[n] ?? String(n);
  const pct = (share: number) => `${Math.round(share * 100)}%`;
  const usd = (value: number) => `$${value.toFixed(2)}`;
  const doc = (path: string) => read(join(ROOT, path)).replace(/\s+/g, ' ');
  const {
    rerouteAfterDays: reroute,
    diversifyAfterDays: diversify,
    demandPlanningDelayDays: plan,
  } = RESPONSE_TIMING;
  const L = SCENARIO_LIMITS;

  // Each claim is text a doc must contain, built from the constant it describes.
  // When a constant changes, the failing claim names the doc to update.
  const claims: [string, string][] = [
    ['README.md', `Buy ${BUFFER_DAYS} extra days of stock`],
    ['README.md', `${diversify} days into any disruption`],
    ['README.md', `(${pct(DIVERSIFIED_SHARES[2])} of orders instead of ${pct(ROUTES[2].share)})`],
    ['docs/GUIDE.md', `hold ${BUFFER_DAYS} extra days of stock`],
    ['docs/GUIDE.md', `supplies ${pct(ROUTES[0].share)} of orders`],
    ['docs/GUIDE.md', `About ${ROUTES[0].lead} days door to door`],
    ['docs/ARCHITECTURE.md', `starts with ${word(BUFFER_DAYS)} extra days of inventory`],
    ['docs/ARCHITECTURE.md', `reacts to a port event after ${word(reroute)} days`],
    [
      'docs/ARCHITECTURE.md',
      `adds ${word(DETOUR_DAYS)} transit days and ${usd(DETOUR_FREIGHT)} freight per unit`,
    ],
    ['docs/ARCHITECTURE.md', `Diversification reacts after ${word(diversify)} days`],
    ['docs/ARCHITECTURE.md', `the same ${word(plan)}-day planning delay`],
    ['docs/ARCHITECTURE.md', `limited to ${MAX_SCENARIO_BYTES / 1024} KB`],
    [
      'docs/ARCHITECTURE.md',
      `horizon to ${L.horizon.min}–${L.horizon.max} days and the trial count to ${L.trials.min}–${L.trials.max}`,
    ],
    ['docs/ARCHITECTURE.md', `Names contain 1–${L.nameLength} printable characters`],
    ['docs/MODEL.md', `plan ${word(plan)} days after a demand step`],
    ['docs/MODEL.md', `react after ${word(reroute)} days`],
    [
      'docs/MODEL.md',
      `moved ${word(DETOUR_DAYS)} days later and it incurs an extra ${usd(DETOUR_FREIGHT)} freight per unit`,
    ],
    ['docs/MODEL.md', `lasting ${word(reroute)} days or less ends before rerouting`],
    ['docs/MODEL.md', `activates ${word(diversify)} days after the event begins`],
    [
      'docs/MODEL.md',
      `shift to ${pct(DIVERSIFIED_SHARES[0])} Shenzhen, ${pct(DIVERSIFIED_SHARES[1])} Ho Chi Minh City, and ${pct(DIVERSIFIED_SHARES[2])} Monterrey`,
    ],
    ['docs/MODEL.md', `Integer ${L.horizon.min}–${L.horizon.max} days`],
    ['docs/MODEL.md', `Integer ${L.trials.min}–${L.trials.max}`],
  ];
  it.each(claims)('%s says "%s"', (path, text) => {
    expect(
      doc(path).includes(text),
      `${path} no longer matches the code. Update it to say: ${text}`,
    ).toBe(true);
  });

  // The supplier tables in three docs restate ROUTES row by row.
  const places: Record<string, RegExp> = {
    shenzhen: /Shenzhen/,
    vietnam: /Vietnam|Ho Chi Minh/,
    mexico: /Mexico|Monterrey/,
  };
  it.each(['README.md', 'docs/ARCHITECTURE.md', 'docs/MODEL.md'])(
    '%s supplier table matches ROUTES',
    (path) => {
      const rows = read(join(ROOT, path))
        .split('\n')
        .filter((line) => line.startsWith('|'));
      for (const route of ROUTES) {
        const row = rows.find((line) => places[route.id].test(line) && line.includes('%'));
        expect(row, `${path}: no table row for ${route.id}`).toBeDefined();
        for (const text of [pct(route.share), `${route.lead} days`, usd(route.freight)])
          expect(row!.includes(text), `${path}: the ${route.id} row should show ${text}`).toBe(
            true,
          );
      }
    },
  );
});
