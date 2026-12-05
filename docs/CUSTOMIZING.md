# Customizing RIPPLE

This guide is for anyone changing RIPPLE's code: adjusting the network, tuning a response, adding a preset, or changing what the atlas scans. If you only want different prices, demand, or disruption timing, you don't need to touch code: edit a scenario file instead (see [the user guide](GUIDE.md#change-any-setting-with-a-scenario-file)).

## What lives where

| To change...                                        | Edit                                                                                      | Notes                                                                                                                                                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default experiment and the four sidebar presets     | `src/simulation/index.ts` (`DEFAULT_SCENARIO`, `PRESETS`)                                 | Presets are ordinary scenarios with a title and subtitle.                                                                                                                                                   |
| Response names and descriptions                     | `src/simulation/index.ts` (`POLICIES`)                                                    | Display text only. Behavior lives in the simulation loop. Response colors live in `src/components/ResilienceAtlas.tsx`, `src/components/resilience-atlas.css`, `src/lib/atlas-export.ts` and `src/App.tsx`. |
| Supplier shares, travel times, capacity, and prices | `src/simulation/index.ts` (`ROUTES`)                                                      | Each field is commented in the code. The map and its copy read these values directly.                                                                                                                       |
| Response timing and costs                           | `src/simulation/index.ts` (`RESPONSE_TIMING`, `BUFFER_DAYS`, `DETOUR_*`, `DIVERSIFIED_*`) | The policy descriptions, map notes, and model dialog read these values directly.                                                                                                                            |
| Input limits (allowed ranges)                       | `src/simulation/index.ts` (`SCENARIO_LIMITS`)                                             | The validator and the sidebar controls both read it.                                                                                                                                                        |
| Atlas durations, severities, and trials per case    | `src/simulation/atlas.ts`                                                                 | `DURATION_CANDIDATES`, `SEVERITY_CANDIDATES`, `ATLAS_TRIALS`.                                                                                                                                               |
| City positions, labels, and roles on the map        | `src/data/network.ts`                                                                     | Visual only; the simulation never reads it.                                                                                                                                                                 |
| Map routes, labels, and inspector text              | `src/components/NetworkMap.tsx`                                                           |                                                                                                                                                                                                             |
| On-screen copy (headings, tour, model dialog)       | `src/App.tsx`, `src/components/ResilienceAtlas.tsx`                                       |                                                                                                                                                                                                             |
| Colors, type sizes, spacing                         | `src/styles.css` and the component CSS files                                              | Follow [the design system](design-system.md).                                                                                                                                                               |

## Change the network or a response

Edit the constants listed above. The app's own copy updates with them. The written docs (`README.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/MODEL.md`) describe the defaults in prose, and `npm run check` fails with the exact sentence to update when a number drifts.

Adding or removing a supplier is a larger change. The route list, the `RouteId` type, the diversification arrays, the road-versus-ocean logic in `leadDraw` (which treats route index 2 as the road route), the map nodes, and the map paths all assume exactly three routes. Treat it as a model redesign with new tests, not a configuration change.

## Add or change a preset

Presets are entries in the `PRESETS` array. Each has an `id`, a `title` and `subtitle` for the sidebar, a `description` (used on the atlas's "choose a disruption" screen), and a full `scenario`.

The sidebar decides which preset is highlighted by comparing disruption types, so the checks allow one preset per disruption type, each with its own seed. To support more presets, change the highlight logic in `src/App.tsx` to track the chosen preset's `id` instead.

The browser tests check the default preset's name and seed, so update `tests/e2e/` if you change `DEFAULT_SCENARIO`.

## Change the atlas grid

The axes live in `src/simulation/atlas.ts`. More cases or trials mean a slower scan, because every case runs all four responses. Changing the grid is a reason to bump `ATLAS_VERSION`; shared atlas links from an older version are then refused with a clear message rather than silently producing different results.

## Version numbers

RIPPLE promises that the same scenario plus the same model version gives the same results. `tests/rules/model-fingerprint.test.ts` holds that promise: it fails when results change without a new `MODEL_VERSION` or `ATLAS_VERSION`, and its message says what to record. Record what changed in `docs/MODEL.md` (and `docs/ATLAS.md` for atlas changes). Bump `version` in `package.json` for an application release. Changing display text, colors, or layout doesn't move the fingerprint.

## Rules the checks enforce

`tests/rules/` turns the project's rules into failing tests with plain-language messages:

- The simulation imports nothing outside `src/simulation/` and reads no clock, global randomness, or browser state.
- The app makes no runtime network calls and loads every asset locally; every runtime dependency has a license notice.
- Text uses the shared type scale and the two self-hosted typefaces; new colors must be added to the approved set on purpose.
- Copy never presents the map animation as shipment positions and uses no em dashes.
- Presets are valid, with one per disruption type and distinct seeds.
- Docs have no broken links, and the numbers they quote match the code.

What the checks cannot judge: whether a model change is a sensible assumption, whether copy is plain and honest, and whether a layout reads well. Those are for review.

## Check your change

```sh
npx playwright install chromium firefox
npm run verify       # types, unit and rule tests, formatting, build, browser tests
```

The unit tests in `src/simulation/simulation.test.ts` check conservation of goods, reproducibility, and that different scenarios favor different responses. If you change the network or a response, some expected winners may legitimately change. Update those tests deliberately, and explain why in your pull request.
