// The sheepdog sim, ported from the prototype (web/sheep/): DOM-free, three-free, deterministic.
//   defaults  SHEEP_DEFAULTS: the tuned defaults (web/sheep/sheep-defaults.json.js)
//   settings  the SETTINGS schema, `params`, tuning levers and the scoring vocabulary
//   math      vec2 helpers, the seeded PRNG (makePRNG), hull and obstacle geometry
//   flock     FlockSim: flock, dog, scoring, courses, bulls
//   assault   the wolf-mortar assault mode (functions over a FlockSim)
//   auto      AutoHandler: the demo handler
// Loading `settings` runs the prototype's boot steps (lever state + assertLevers, which logs one line).
export * from './defaults';
export * from './settings';
export * from './math';
export * from './flock';
export * from './assault';
export * from './auto';
