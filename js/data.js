// Static training knowledge: muscles, priority tiers, movement slots and splits.
// The exercise library lives in js/exercises/, the references in js/science.js.

export const MUSCLES = [
  { id: 'chest_upper', name: 'Upper chest', group: 'Chest' },
  { id: 'chest', name: 'Mid & lower chest', group: 'Chest' },
  { id: 'delts_front', name: 'Front delts', group: 'Shoulders' },
  { id: 'delts_side', name: 'Side delts', group: 'Shoulders' },
  { id: 'delts_rear', name: 'Rear delts', group: 'Shoulders' },
  { id: 'lats', name: 'Lats', group: 'Back' },
  { id: 'upper_back', name: 'Upper back', group: 'Back' },
  { id: 'traps', name: 'Upper traps', group: 'Back' },
  { id: 'lower_back', name: 'Lower back', group: 'Back' },
  { id: 'neck', name: 'Neck', group: 'Back' },
  { id: 'biceps', name: 'Biceps', group: 'Arms' },
  { id: 'triceps', name: 'Triceps', group: 'Arms' },
  { id: 'forearms', name: 'Forearms', group: 'Arms' },
  { id: 'abs', name: 'Abs', group: 'Core' },
  { id: 'obliques', name: 'Obliques', group: 'Core' },
  { id: 'quads', name: 'Quads', group: 'Legs' },
  { id: 'hamstrings', name: 'Hamstrings', group: 'Legs' },
  { id: 'glutes', name: 'Glutes', group: 'Legs' },
  { id: 'adductors', name: 'Adductors', group: 'Legs' },
  { id: 'abductors', name: 'Hip abductors', group: 'Legs' },
  { id: 'calves', name: 'Calves', group: 'Legs' },
  { id: 'tibialis', name: 'Shins', group: 'Legs' },
];
export const MUSCLE = Object.fromEntries(MUSCLES.map(m => [m.id, m]));

// Hours until a muscle is ready to train hard again after about 6 hard sets, before anything is known about
// you. basis says how solid the number is: measured = strength was tracked for days after a session,
// inferred = borrowed from a related muscle or movement, guess = no useful study found.
export const RECOVERY = {
  chest_upper: { hours: 44, basis: 'inferred' }, chest: { hours: 44, basis: 'measured' },
  delts_front: { hours: 40, basis: 'inferred' }, delts_side: { hours: 36, basis: 'guess' }, delts_rear: { hours: 36, basis: 'guess' },
  lats: { hours: 40, basis: 'inferred' }, upper_back: { hours: 40, basis: 'guess' }, traps: { hours: 36, basis: 'inferred' },
  lower_back: { hours: 52, basis: 'measured' }, neck: { hours: 36, basis: 'guess' },
  biceps: { hours: 36, basis: 'measured' }, triceps: { hours: 40, basis: 'measured' }, forearms: { hours: 36, basis: 'inferred' },
  abs: { hours: 36, basis: 'guess' }, obliques: { hours: 36, basis: 'guess' },
  quads: { hours: 48, basis: 'measured' }, hamstrings: { hours: 52, basis: 'measured' }, glutes: { hours: 48, basis: 'inferred' },
  adductors: { hours: 48, basis: 'inferred' }, abductors: { hours: 36, basis: 'guess' }, calves: { hours: 36, basis: 'measured' },
  tibialis: { hours: 36, basis: 'guess' },
};
export const BASIS = {
  measured: 'Starting value from studies that tracked this muscle’s strength for days after training.',
  inferred: 'Starting value borrowed from related muscles or lifts, because this one was hardly studied.',
  guess: 'Starting value is an estimate. No study measured recovery of this muscle in lifters, so your own ratings matter most here.',
};

// Weekly hard sets per priority level (helper sets count ½). sets = starting point, min/max = how far
// your own log may move it, calib = the moderate dose used in calibration weeks. minDirect = share that
// must come from direct work, so growing muscles still get their own exercises.
// Growth is detectable from ~4 sets a week and keeps rising with each set worth less (Pelland 2026);
// 10+ is the general recommendation (ACSM 2026). Young adults hold muscle on very little (Bickel 2011).
export const TIERS = {
  priority: { label: 'Priority', sets: 16, min: 10, max: 24, calib: 11, minDirect: 0.6, rank: 0 },
  grow: { label: 'Grow', sets: 11, min: 8, max: 18, calib: 9, minDirect: 0.45, rank: 1 },
  maintain: { label: 'Maintain', sets: 5, min: 4, max: 7, calib: 5, minDirect: 0.4, rank: 2 },
  indirect: { label: 'Indirect only', sets: 0, min: 0, max: 0, calib: 0, minDirect: 0, rank: 3 },
};
export const TIER_ORDER = ['priority', 'grow', 'maintain', 'indirect'];

// Starting points for the priority editor. Upper-body focus is the default.
export const PRESETS = {
  upper: {
    label: 'Upper-body focus',
    priorities: {
      chest_upper: 'priority', delts_side: 'priority', lats: 'priority', biceps: 'priority', triceps: 'priority',
      chest: 'grow', upper_back: 'grow', delts_rear: 'grow', abs: 'grow', forearms: 'grow',
      quads: 'maintain', hamstrings: 'maintain', glutes: 'maintain', calves: 'maintain',
      delts_front: 'indirect', traps: 'indirect', lower_back: 'indirect', neck: 'indirect', obliques: 'indirect', adductors: 'indirect', abductors: 'indirect', tibialis: 'indirect',
    },
  },
  chest: {
    label: 'Chest up, back maintained',
    priorities: {
      chest_upper: 'priority', chest: 'priority', delts_side: 'priority', biceps: 'grow', triceps: 'priority',
      delts_rear: 'grow', abs: 'grow', quads: 'grow', hamstrings: 'grow',
      lats: 'maintain', upper_back: 'maintain', forearms: 'maintain', glutes: 'maintain', calves: 'maintain',
      delts_front: 'indirect', traps: 'indirect', lower_back: 'indirect', neck: 'indirect', obliques: 'indirect', adductors: 'indirect', abductors: 'indirect', tibialis: 'indirect',
    },
  },
  balanced: {
    label: 'Balanced',
    priorities: {
      chest_upper: 'grow', chest: 'grow', delts_side: 'grow', delts_rear: 'grow', lats: 'grow', upper_back: 'grow',
      biceps: 'grow', triceps: 'grow', abs: 'grow', quads: 'grow', hamstrings: 'grow', glutes: 'grow', calves: 'grow',
      forearms: 'maintain', delts_front: 'indirect',
      traps: 'indirect', lower_back: 'indirect', neck: 'indirect', obliques: 'indirect', adductors: 'indirect', abductors: 'indirect', tibialis: 'indirect',
    },
  },
  lower: {
    label: 'Lower-body focus',
    priorities: {
      glutes: 'priority', quads: 'priority', hamstrings: 'priority',
      calves: 'grow', abs: 'grow', lats: 'grow', upper_back: 'grow', delts_side: 'grow',
      chest_upper: 'maintain', chest: 'maintain', delts_rear: 'maintain', biceps: 'maintain', triceps: 'maintain', forearms: 'maintain',
      delts_front: 'indirect', traps: 'indirect', lower_back: 'indirect', neck: 'indirect', obliques: 'indirect',
      adductors: 'maintain', abductors: 'maintain', tibialis: 'indirect',
    },
  },
};
export const BASELINE_PRIORITIES = PRESETS.upper.priorities;

export const EXPERIENCE = {
  beginner: { label: 'Under 1 year', mult: 0.8 },
  intermediate: { label: '1–3 years', mult: 1 },
  advanced: { label: '3+ years', mult: 1.1 },
};

// Reps in reserve. Stopping 1–2 short grew as much as failure with less fatigue (Refalo 2024); the first
// week of a block starts one easier. easySets = share of the normal sets in an easy week.
export const EFFORT = { compound: 2, isolation: 1, calibration: 2, easy: 4, easySets: 0.5 };

// Seconds between sets. No detectable growth benefit past ~90 s (Singer 2024), but reps hold up better
// with 2+ min (Rosa 2023), so big lifts get 2½–3 min. Your own rep drop-off adjusts it (engine.restFor):
// dropMax/dropMin = share of reps lost per extra set that counts as too little / more than enough rest,
// enough = resting this long rules out short rest as the reason, maxReps = above this, reps say little.
export const REST = { lower: 180, upper: 150, isolation: 105, small: 90, floor: 60, step: 30, dropMax: 0.2, dropMin: 0.03, afterFailure: 30, enough: 180, maxReps: 15 };

// Weekly review: the strength trend per muscle decides its sets. Changes are small and rare on purpose:
// 2 sets at a time and 4 weeks between changes works as well as faster steps (Enes 2026).
// Strength varies a few percent from day to day, so the trend is judged by probability, starting from what
// trained lifters usually gain (prior, share per week). Fewer sets need `sure` probability, two more need `sureFlat`:
// in simulated logs over 10 weeks that finds a real plateau about 3 to 4 times as often as it misreads normal progress.
export const REVIEW = {
  window: 56, wait: 28, minExposures: 6, minWeeks: 3, maxChanges: 3, maxWeeks: 8,
  prior: { mean: 0.004, sd: 0.005 }, noise: 0.025, flat: 0.001, falling: -0.003, sure: 0.75, sureFlat: 0.7,
};

// Movement slots. The plan is built from these, so a gym and a home session credit the same muscles.
// map = how much of a set each muscle gets credit for (1 = main muscle, ½ = clear helper, ¼ = minor).
export const SLOTS = {
  incline_press: { name: 'Incline press', muscle: 'chest_upper', compound: true, rest: 150, map: { chest_upper: 1, chest: 0.5, delts_front: 0.5, triceps: 0.5 } },
  incline_fly: { name: 'Upper-chest fly', muscle: 'chest_upper', compound: false, rest: 105, map: { chest_upper: 1, chest: 0.5 } },
  chest_press: { name: 'Chest press', muscle: 'chest', compound: true, rest: 150, map: { chest: 1, chest_upper: 0.5, delts_front: 0.5, triceps: 0.5 } },
  chest_fly: { name: 'Chest fly', muscle: 'chest', compound: false, rest: 105, map: { chest: 1, chest_upper: 0.5 } },
  vertical_pull: { name: 'Vertical pull', muscle: 'lats', compound: true, rest: 150, map: { lats: 1, biceps: 0.5, upper_back: 0.5, delts_rear: 0.25, forearms: 0.25 } },
  lat_iso: { name: 'Lat isolation', muscle: 'lats', compound: false, rest: 105, map: { lats: 1 } },
  row: { name: 'Row', muscle: 'upper_back', compound: true, rest: 150, map: { upper_back: 1, lats: 0.5, delts_rear: 0.5, biceps: 0.5, forearms: 0.25 } },
  shrug: { name: 'Shrug', muscle: 'traps', compound: false, rest: 105, map: { traps: 1 } },
  back_ext: { name: 'Back extension', muscle: 'lower_back', compound: false, rest: 120, map: { lower_back: 1, glutes: 0.5, hamstrings: 0.5 } },
  neck: { name: 'Neck', muscle: 'neck', compound: false, rest: 75, map: { neck: 1 } },
  overhead_press: { name: 'Overhead press', muscle: 'delts_front', compound: true, rest: 150, map: { delts_front: 1, delts_side: 0.5, triceps: 0.5 } },
  front_raise: { name: 'Front raise', muscle: 'delts_front', compound: false, rest: 90, map: { delts_front: 1 } },
  lateral_raise: { name: 'Lateral raise', muscle: 'delts_side', compound: false, rest: 90, map: { delts_side: 1 } },
  rear_delt: { name: 'Rear-delt fly', muscle: 'delts_rear', compound: false, rest: 90, map: { delts_rear: 1, upper_back: 0.5 } },
  curl: { name: 'Curl', muscle: 'biceps', compound: false, rest: 105, map: { biceps: 1, forearms: 0.5 } },
  triceps_oh: { name: 'Overhead triceps', muscle: 'triceps', compound: false, rest: 105, map: { triceps: 1 } },
  triceps_ext: { name: 'Triceps extension', muscle: 'triceps', compound: false, rest: 105, map: { triceps: 1 } },
  forearm: { name: 'Forearms', muscle: 'forearms', compound: false, rest: 75, map: { forearms: 1 } },
  abs: { name: 'Abs', muscle: 'abs', compound: false, rest: 75, map: { abs: 1 } },
  oblique: { name: 'Obliques', muscle: 'obliques', compound: false, rest: 75, map: { obliques: 1 } },
  squat: { name: 'Squat pattern', muscle: 'quads', compound: true, rest: 180, map: { quads: 1, glutes: 1, adductors: 0.5 } },
  quad_iso: { name: 'Quad isolation', muscle: 'quads', compound: false, rest: 105, map: { quads: 1 } },
  hinge: { name: 'Hip hinge', muscle: 'hamstrings', compound: true, rest: 180, map: { hamstrings: 1, glutes: 0.5, lower_back: 0.5 } },
  leg_curl: { name: 'Leg curl', muscle: 'hamstrings', compound: false, rest: 105, map: { hamstrings: 1 } },
  glute: { name: 'Glutes', muscle: 'glutes', compound: true, rest: 150, map: { glutes: 1 } },
  adduction: { name: 'Hip adduction', muscle: 'adductors', compound: false, rest: 90, map: { adductors: 1 } },
  abduction: { name: 'Hip abduction', muscle: 'abductors', compound: false, rest: 90, map: { abductors: 1 } },
  calf: { name: 'Calf raise', muscle: 'calves', compound: false, rest: 90, map: { calves: 1 } },
  tibialis: { name: 'Shin raise', muscle: 'tibialis', compound: false, rest: 75, map: { tibialis: 1 } },
};

// Movements that train each muscle directly, the preferred one first.
export const MUSCLE_SLOTS = {
  chest_upper: ['incline_press', 'incline_fly'],
  chest: ['chest_press', 'chest_fly'],
  delts_front: ['overhead_press', 'front_raise'],
  delts_side: ['lateral_raise'],
  delts_rear: ['rear_delt'],
  lats: ['vertical_pull', 'lat_iso'],
  upper_back: ['row'],
  traps: ['shrug'],
  lower_back: ['back_ext'],
  neck: ['neck'],
  biceps: ['curl'],
  triceps: ['triceps_oh', 'triceps_ext'],
  forearms: ['forearm'],
  abs: ['abs'],
  obliques: ['oblique'],
  quads: ['squat', 'quad_iso'],
  hamstrings: ['leg_curl', 'hinge'],
  glutes: ['glute'],
  adductors: ['adduction'],
  abductors: ['abduction'],
  calves: ['calf'],
  tibialis: ['tibialis'],
};

// Where the plan starts in a normal gym, per movement. Your own picks, favourites and history win over these.
export const DEFAULT_PICKS = {
  incline_press: ['incline_db_press', 'incline_machine_press', 'incline_smith_press'],
  incline_fly: ['incline_cable_fly', 'low_high_fly'],
  chest_press: ['machine_chest_press', 'flat_db_press', 'bench_press'],
  chest_fly: ['pec_deck', 'seated_cable_fly', 'cable_fly'],
  vertical_pull: ['lat_pulldown', 'neutral_pulldown', 'pullup'],
  lat_iso: ['single_arm_lat_prayer', 'lat_prayer', 'machine_pullover'],
  row: ['chest_supported_row', 'seated_cable_row', 'one_arm_db_row'],
  shrug: ['db_shrug', 'cable_shrug'],
  back_ext: ['back_extension_45', 'machine_back_extension'],
  neck: ['plate_neck_curl', 'plate_neck_extension'],
  overhead_press: ['machine_shoulder_press', 'seated_db_press'],
  front_raise: ['cable_front_raise'],
  lateral_raise: ['cable_lateral', 'db_lateral', 'machine_lateral'],
  rear_delt: ['reverse_pec_deck', 'cable_rear_fly'],
  curl: ['bayesian_curl', 'incline_db_curl', 'preacher_curl', 'hammer_curl'],
  triceps_oh: ['oh_cable_ext', 'single_arm_oh_cable_ext', 'oh_db_ext'],
  triceps_ext: ['rope_pushdown', 'bar_pushdown', 'skull_crusher'],
  forearm: ['db_wrist_curl', 'reverse_curl', 'cable_wrist_curl'],
  abs: ['cable_crunch', 'machine_crunch', 'hanging_leg_raise'],
  oblique: ['cable_side_bend', 'cable_side_crunch'],
  squat: ['hack_squat', 'leg_press', 'smith_squat'],
  quad_iso: ['leg_extension', 'reclined_leg_extension'],
  hinge: ['rdl', 'db_rdl'],
  leg_curl: ['seated_leg_curl', 'lying_leg_curl'],
  glute: ['hip_thrust', 'machine_hip_thrust', 'cable_kickback_bench'],
  adduction: ['adductor_machine'],
  abduction: ['lean_hip_abduction', 'hip_abduction_machine'],
  calf: ['standing_calf', 'leg_press_calf'],
  tibialis: ['cable_tibialis'],
};

// When neither a movement nor the muscle's other movements can be done with the kit at hand,
// use the closest related movement (e.g. no backpack for lateral raises: pike push-ups).
export const SLOT_FALLBACK = {
  incline_press: 'chest_press', incline_fly: 'incline_press', chest_fly: 'chest_press', lateral_raise: 'overhead_press', front_raise: 'overhead_press',
  forearm: 'curl', lat_iso: 'vertical_pull', vertical_pull: 'row', rear_delt: 'row', quad_iso: 'squat', leg_curl: 'hinge', glute: 'hinge',
  back_ext: 'hinge', oblique: 'abs', adduction: 'squat', abduction: 'glute',
};

// gym; home = pull-up bar, kettlebells, dumbbells; anywhere = bodyweight, a door and a towel,
// optionally a chair and a backpack you can load with books or water bottles.
export const LOCATIONS = { gym: 'Gym', home: 'Home', anywhere: 'Anywhere' };

const CHEST = ['chest_upper', 'chest'];
const DELTS = ['delts_side', 'delts_rear', 'delts_front'];
const BACK = ['lats', 'upper_back', 'traps', 'neck'];
const ARMS = ['biceps', 'triceps', 'forearms'];
const LEGS = ['quads', 'hamstrings', 'glutes', 'adductors', 'abductors', 'calves', 'tibialis', 'lower_back'];
const CORE = ['abs', 'obliques'];
const UPPER = [...CHEST, ...DELTS, ...BACK, ...ARMS];
const LOWER = [...LEGS, ...CORE];
const FULL = [...UPPER, ...LOWER];
const PUSH = [...CHEST, 'delts_front', 'delts_side', 'triceps'];
const PULL = [...BACK, 'delts_rear', 'biceps', 'forearms'];

const PUSH_LEGS = [...PUSH, 'quads', 'adductors', 'calves', 'abs'];
const PULL_LEGS = [...PULL, 'hamstrings', 'glutes', 'abductors', 'lower_back', 'tibialis', 'obliques', 'abs', 'calves'];
const TORSO = [...CHEST, ...BACK, ...DELTS, ...CORE];
const LIMBS = [...LEGS, ...ARMS];
const CHEST_BACK = [...CHEST, ...BACK];
const DELTS_ARMS = [...DELTS, ...ARMS, ...CORE];
const LEGS_DELTS = [...LOWER, 'delts_side', 'delts_rear'];

// Ready-made weeks per number of training days: which muscles may be trained directly on which day.
// The planner fills them for your recovery, time and priorities and scores each. The split made for you
// (planner.tailorSplit) and your own splits (state.splits) don't come from here.
const day = (name, muscles) => ({ name, muscles });
const abc = (n, ...list) => 'ABCDEF'.slice(0, n).split('').flatMap(x => list.map(([name, ms]) => day(`${name} ${x}`, ms)));
export const SPLITS = {
  2: [
    { id: 'full2', name: 'Full body', note: 'Everything twice a week', days: abc(2, ['Full Body', FULL]) },
    { id: 'pp2', name: 'Push + quads / pull + hamstrings', note: 'Half of the body per day', days: [day('Push + Quads', PUSH_LEGS), day('Pull + Hamstrings', PULL_LEGS)] },
    { id: 'ul2', name: 'Upper / lower', note: 'Each half once a week', days: [day('Upper', UPPER), day('Lower', LOWER)] },
  ],
  3: [
    { id: 'full3', name: 'Full body', note: 'Everything three times a week', days: abc(3, ['Full Body', FULL]) },
    { id: 'ulf3', name: 'Upper / lower / full', note: 'Everything twice a week', days: [day('Upper', UPPER), day('Lower', LOWER), day('Full Body', FULL)] },
    { id: 'ppl3', name: 'Push / pull / legs', note: 'Everything once a week', days: [day('Push', PUSH), day('Pull', PULL), day('Legs', LOWER)] },
    { id: 'cba3', name: 'Chest + back / legs / delts + arms', note: 'Everything once, arms get a second hit from pressing and rowing', days: [day('Chest + Back', CHEST_BACK), day('Legs', LOWER), day('Delts + Arms', DELTS_ARMS)] },
  ],
  4: [
    { id: 'hybrid4', name: 'Upper + legs with arms', note: 'Upper body twice, arms and delts four times', days: [day('Upper A', UPPER), day('Legs + Arms', [...LOWER, ...ARMS]), day('Upper B', UPPER), day('Legs + Delts', [...LEGS_DELTS, 'forearms'])] },
    { id: 'ul4', name: 'Upper / lower', note: 'The classic, everything twice a week', days: abc(2, ['Upper', UPPER], ['Lower', LOWER]) },
    { id: 'torso4', name: 'Torso / limbs', note: 'Arms get their own fresh days with legs', days: abc(2, ['Torso', TORSO], ['Limbs', LIMBS]) },
    { id: 'pp4', name: 'Push + quads / pull + hamstrings', note: 'Pushing and pulling muscles twice each', days: abc(2, ['Push + Quads', PUSH_LEGS], ['Pull + Hamstrings', PULL_LEGS]) },
    { id: 'pplu4', name: 'Push / pull / legs / upper', note: 'Upper body twice, legs once', days: [day('Push', PUSH), day('Pull', PULL), day('Legs', LOWER), day('Upper', UPPER)] },
    { id: 'cbaf4', name: 'Chest + back / legs / delts + arms / full', note: 'Focus days plus one full-body day', days: [day('Chest + Back', CHEST_BACK), day('Legs', LOWER), day('Delts + Arms', DELTS_ARMS), day('Full Body', FULL)] },
    { id: 'full4', name: 'Full body', note: 'A bit of everything every day', days: abc(4, ['Full Body', FULL]) },
  ],
  5: [
    { id: 'ulu5', name: 'Upper / legs + third upper day', note: 'Upper body three times, legs twice', days: [day('Upper A', UPPER), day('Legs A', LOWER), day('Upper B', UPPER), day('Legs B', LOWER), day('Upper C', UPPER)] },
    { id: 'ulppl5', name: 'Upper / lower + push / pull / legs', note: 'Everything twice a week', days: [day('Upper', UPPER), day('Lower', LOWER), day('Push', PUSH), day('Pull', PULL), day('Legs', LOWER)] },
    { id: 'pplul5', name: 'Push / pull / legs + upper / lower', note: 'Everything twice, focus days first', days: [day('Push', PUSH), day('Pull', PULL), day('Legs', LOWER), day('Upper', UPPER), day('Lower', LOWER)] },
    { id: 'cbaul5', name: 'Chest + back / delts + arms / legs + upper / lower', note: 'Everything twice a week', days: [day('Chest + Back', CHEST_BACK), day('Delts + Arms', DELTS_ARMS), day('Legs', LOWER), day('Upper', UPPER), day('Lower', LOWER)] },
    { id: 'full5', name: 'Full body', note: 'A few sets of everything every day', days: abc(5, ['Full Body', FULL]) },
    { id: 'bro5', name: 'One area a day', note: 'Chest, back, legs, delts, arms. Most muscles only once a week', days: [day('Chest', CHEST), day('Back', [...BACK, 'delts_rear']), day('Legs', LOWER), day('Delts', [...DELTS, 'traps', ...CORE]), day('Arms', [...ARMS, ...CORE])] },
  ],
  6: [
    { id: 'ppl6', name: 'Push / pull / legs + delts', note: 'Everything twice, delts four times', days: abc(2, ['Push', PUSH], ['Pull', PULL], ['Legs + Delts', LEGS_DELTS]) },
    { id: 'ul6', name: 'Upper / lower', note: 'Everything three times a week', days: abc(3, ['Upper', UPPER], ['Lower', LOWER]) },
    { id: 'arnold6', name: 'Chest + back / delts + arms / legs', note: 'Everything twice, chest and back together', days: abc(2, ['Chest + Back', CHEST_BACK], ['Delts + Arms', DELTS_ARMS], ['Legs', LOWER]) },
    { id: 'ppla6', name: 'Push / pull / legs + chest-back / arms / legs', note: 'Two different ways to train everything twice', days: [day('Push', PUSH), day('Pull', PULL), day('Legs A', LOWER), day('Chest + Back', CHEST_BACK), day('Delts + Arms', DELTS_ARMS), day('Legs B', LOWER)] },
    { id: 'torso6', name: 'Torso / limbs', note: 'Everything three times a week', days: abc(3, ['Torso', TORSO], ['Limbs', LIMBS]) },
    { id: 'pp6', name: 'Push + quads / pull + hamstrings', note: 'Pushing and pulling muscles three times each', days: abc(3, ['Push + Quads', PUSH_LEGS], ['Pull + Hamstrings', PULL_LEGS]) },
    { id: 'full6', name: 'Full body', note: 'A few sets of everything every day', days: abc(6, ['Full Body', FULL]) },
  ],
};
// Default training weekdays (0 = Monday), spaced to leave recovery time.
export const WEEKDAYS = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Harder ways to do the same weight once you outgrow your heaviest dumbbell or kettlebell.
export const TECHNIQUE_LEVELS = [
  { name: 'Standard', cue: '' },
  { name: '3-s lowering', cue: 'Take 3 full seconds on every lowering.' },
  { name: 'Pause in the stretch', cue: '3-s lowering, then hold 2 s in the stretched position.' },
  { name: '1½ reps', cue: 'Go down, come halfway up, go back down, then all the way up. That is one rep.' },
];
