// ================= TRACK DATA =================
// Pure data (no three.js, no DOM): one entry per race, in level order.
//
// ctrl: [x, z, y] control points of a closed centripetal Catmull-Rom curve (y = elevation, optional).
// Positions along the track ("spec") are either a fraction 0..1 of the lap, or [ctrlIndex, metres]
// (metres before (-) or after (+) that control point). Lateral positions ("latF") are -1..1 across
// the drivable width (+1 = left side when driving).
//
// boxes      item box rows (spec)
// pads       boost pads [spec, latF]
// strips     full-width boost strips (spec)
// gaps       [spec, length]: no road for `length` metres; a launch ramp and a boost strip are added before it
// ramps      kicker ramps (spec of the lip): the road rises 1.5 m and drops back, so karts jump
// warps      ctrl index i: the road from ctrl i to ctrl i+1 is replaced by a pair of portals
// shortcuts  [fromSpec, latF, toSpec]: a small side portal that jumps you forward
// ice        [spec, length]: slippery section
// obstacles  { type: 'bumper' | 'oil' | 'piston' | 'spinner' | 'pendulum' | 'jumppad', at: spec, lat?: latF, ... }
// aiSpeed    added to every AI kart's top speed (difficulty)
// aiShortcut chance that an AI kart takes a shortcut portal

export const TRACKS = [
  {
    id: 'valley', name: 'Green Valley', theme: 'meadow', difficulty: 1, laps: 3, width: 26,
    aiSpeed: 0, aiShortcut: 0,
    ctrl: [[0,-150],[100,-160],[170,-110],[180,-20],[120,30],[60,10],[10,50],[20,120],[90,150],[160,140],[200,190],[150,240],[30,240],[-80,210],[-150,150],[-170,50],[-120,-30],[-160,-100],[-100,-160]],
    boxes: [0.125, 0.375, 0.65, 0.875],
    pads: [[0.25, 0], [0.5167, -0.45], [0.775, 0.45]],
    grandstand: 0.033,
  },
  {
    id: 'canyon', name: 'Sunset Canyon', theme: 'canyon', difficulty: 2, laps: 3, width: 26,
    aiSpeed: 0.8, aiShortcut: 0,
    ctrl: [[0,-230,0],[130,-240,0],[240,-200,3],[300,-110,7],[290,-10,12],[230,60,13],[150,70,8],[90,120,3],[100,200,0],[180,240,3],[270,270,7],[290,350,9],[210,410,7],[70,400,3],[-60,360,1],[-150,290,5],[-200,190,10],[-190,90,15],[-220,-10,6],[-200,-130,0],[-110,-210,0]],
    ramps: [[4, 30], [17, 10]],
    boxes: [0.1, [8, 0], [13, 30], [19, 0]],
    pads: [[[2, 40], 0], [[9, 30], -0.5], [[15, 10], 0.5]],
    obstacles: [
      { type: 'bumper', at: [3, 20], lat: 0.45, size: 2.2 },
      { type: 'bumper', at: [3, 50], lat: -0.4, size: 2.2 },
      { type: 'oil', at: [6, 0], lat: 0.2 },
      { type: 'bumper', at: [10, 30], lat: 0, size: 2.6 },
      { type: 'oil', at: [12, 20], lat: -0.4 },
      { type: 'bumper', at: [14, 30], lat: 0.5, size: 2 },
      { type: 'bumper', at: [14, 30], lat: -0.5, size: 2 },
      { type: 'oil', at: [18, 40], lat: 0.35 },
    ],
    grandstand: 0.035,
  },
  {
    id: 'frost', name: 'Frost Peak', theme: 'frost', difficulty: 3, laps: 3, width: 26,
    aiSpeed: 1.6, aiShortcut: 0,
    ctrl: [[0,-270,0],[140,-270,0],[250,-230,3],[300,-150,9],[260,-80,15],[170,-50,20],[120,10,24],[170,70,29],[260,90,33],[310,170,39],[280,260,45],[190,300,49],[60,330,50],[-130,320,32],[-230,270,26],[-280,180,20],[-240,90,15],[-160,50,12],[-130,-30,9],[-200,-110,6],[-220,-200,2],[-120,-265,0]],
    warps: [12],
    boxes: [0.08, [7, 20], [13, 40], [18, 0]],
    pads: [[[2, 30], 0], [[10, 0], 0.4], [[16, 0], -0.4]],
    ramps: [[1, 40]],
    ice: [[[4, 0], 70], [[14, 10], 90], [[19, 0], 60]],
    obstacles: [
      { type: 'pendulum', at: [8, 30] },
      { type: 'pendulum', at: [11, 40], phase: 1.5 },
      { type: 'bumper', at: [15, 60], lat: 0.5, size: 2.4 },
      { type: 'bumper', at: [17, 20], lat: -0.3, size: 2.4 },
      { type: 'pendulum', at: [20, 30], phase: 0.7 },
    ],
    grandstand: 0.035,
  },
  {
    id: 'lava', name: 'Lava Forge', theme: 'lava', difficulty: 4, laps: 3, width: 26,
    aiSpeed: 2.4, aiShortcut: 0.35,
    ctrl: [[0,-240,4],[130,-250,4],[240,-210,6],[300,-120,10],[300,-20,14],[250,60,12],[160,80,8],[90,140,6],[120,230,8],[220,270,12],[300,340,16],[230,420,18],[100,430,16],[-90,390,12],[-200,320,8],[-260,220,6],[-230,110,9],[-280,10,12],[-260,-110,8],[-160,-200,5],[-70,-240,4]],
    warps: [12],
    gaps: [[[3, 40], 24], [[17, 40], 26]],
    shortcuts: [[[6, -10], -0.55, [8, 20]]],
    boxes: [0.07, [6, 30], [10, 20], [15, 20]],
    pads: [[[9, 40], 0], [[14, 20], 0.5]],
    obstacles: [
      { type: 'piston', at: [1, 40] },
      { type: 'spinner', at: [5, 30] },
      { type: 'piston', at: [8, 50], phase: 1.2 },
      { type: 'spinner', at: [11, 20], speed: -1.1 },
      { type: 'piston', at: [15, 50], phase: 2.1 },
      { type: 'bumper', at: [19, 30], lat: 0.4, size: 2.4 },
      { type: 'oil', at: [19, 70], lat: -0.4 },
    ],
    grandstand: 0.03,
  },
  {
    id: 'star', name: 'Star Circuit', theme: 'space', difficulty: 5, laps: 3, width: 26,
    aiSpeed: 3.2, aiShortcut: 0.5,
    ctrl: [[0,-280,20],[150,-290,20],[270,-240,26],[320,-140,34],[300,-40,42],[220,10,46],[130,-10,48],[60,40,50],[70,130,52],[160,170,54],[260,150,56],[350,200,58],[330,330,40],[230,390,34],[100,400,30],[-100,380,44],[-220,330,50],[-300,230,46],[-290,110,38],[-220,30,30],[-280,-60,26],[-260,-180,22],[-150,-265,20]],
    warps: [11, 14],
    gaps: [[[1, 30], 24], [[8, 20], 26], [[19, 10], 28]],
    shortcuts: [[[4, 0], 0.55, [6, 40]], [[17, 10], -0.55, [18, 60]]],
    boxes: [0.06, [5, 40], [12, 50], [16, 40]],
    pads: [[[3, 30], -0.4], [[13, 40], 0], [[21, 0], 0.4]],
    obstacles: [
      { type: 'spinner', at: [2, 50] },
      { type: 'piston', at: [5, 70] },
      { type: 'pendulum', at: [7, 30] },
      { type: 'jumppad', at: [9, 60], lat: 0 },
      { type: 'spinner', at: [13, 10], speed: 1.3 },
      { type: 'piston', at: [16, 40], phase: 1.6 },
      { type: 'pendulum', at: [18, 20], phase: 1 },
      { type: 'spinner', at: [20, 40], speed: -1.2 },
      { type: 'piston', at: [21, 50], phase: 0.5 },
    ],
    grandstand: 0.03,
  },
];
