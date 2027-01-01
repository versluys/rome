// What the highlight reel shows (#441), for people who have never seen the game. Every stage is the real game in a frame: `scene` says which
// page opens in it (scene.ts), and a try with an `act` has a button that does it there. Stages with the same scene share one frame.
export type SceneName = 'map' | 'field' | 'walls' | 'sea';
export type Act = 'shasta' | 'tahoe' | 'bay' | 'whitney' | 'army' | 'enemy' | 'chain' | 'caravan' | 'city' | 'streets' | 'ranks' | 'captain' | 'field' | 'walls' | 'pick' | 'none';
export interface Try { readonly text: string; readonly act: Act }
export interface Stage {
  readonly id: string; readonly name: string; readonly scene: SceneName;
  /** On the card before the stage. */ readonly says: string; readonly facts: readonly string[];
  /** What to do there with the mouse or a finger. */ readonly hint: string;
  /** Done when the stage opens. */ readonly first: Act;
  readonly tries: readonly Try[];
}

export const STAGES: readonly Stage[] = [
  {
    id: 'land', name: 'The land', scene: 'map', first: 'shasta',
    says: 'Five western states, built from real survey data. The mountains, rivers, roads and mines lie where they lie on earth, and they decide what an empire can do.',
    facts: ['California, Oregon, Washington, Nevada and Idaho', '6,250 land hexes, 10 miles across', 'Snow closes the high passes in winter'],
    hint: 'Drag to move the map. Zoom in close.',
    tries: [{ text: 'Mount Shasta', act: 'shasta' }, { text: 'Lake Tahoe', act: 'tahoe' }, { text: 'The bay', act: 'bay' }, { text: 'Mount Whitney', act: 'whitney' }],
  },
  {
    id: 'campaign', name: 'The campaign', scene: 'map', first: 'army',
    says: 'Lead one of four peoples, one season at a time. Here you are Aquilar, six years in. A Tallas raiding party has crossed into your land.',
    facts: ['54 regions, each with a capital', 'Three rivals who trade, treat and go to war', 'Fight a battle yourself or have it settled'],
    hint: 'Press the enemy army to attack it, or end the turn.',
    tries: [{ text: 'Your army', act: 'army' }, { text: 'The raiders', act: 'enemy' }],
  },
  {
    id: 'supply', name: 'The supply chain', scene: 'map', first: 'chain',
    says: 'Good arms start in a mine. Copper and tin become bronze, and bronze and iron become armor. Aquilar has no tin of its own, so its caravans fetch it from Almadena, far to the south.',
    facts: ['Every load travels the map, and can be cut off', 'Foundries and forges turn metal into arms', 'Lose the tin road and the smiths stand still'],
    hint: 'Press a mine or a workshop to follow its metal.',
    tries: [{ text: 'The whole chain', act: 'chain' }, { text: 'Find the tin caravan', act: 'caravan' }],
  },
  {
    id: 'city', name: 'The cities', scene: 'map', first: 'city',
    says: 'Gabriel is the seat of Aquilar. Cities feed the realm, pay its taxes, raise its walls and train its soldiers, and they draw on the land around them.',
    facts: ['Coin, grain and men come from real soil and trade', 'Buildings decide who can be trained', 'Towns grow when a region does well'],
    hint: 'Train a unit, change the taxes or start a building.',
    tries: [{ text: 'Inside Gabriel', act: 'city' }, { text: 'Gabriel on the map', act: 'streets' }],
  },
  {
    id: 'battle', name: 'The battlefield', scene: 'field', first: 'none',
    says: 'When armies meet, you command them in real time. Hundreds of men fight on ground cut from real terrain. Flank them, break their nerve, and they run.',
    facts: ['Every soldier is simulated', 'Morale, fatigue, charges and missiles', 'Sieges with rams, sappers and breaches'],
    hint: 'Press one of your units, then the ground or an enemy.',
    tries: [{ text: 'Stand in the ranks', act: 'ranks' }, { text: 'Let the captain lead', act: 'captain' }, { text: 'Storm a city', act: 'walls' }],
  },
  {
    id: 'sea', name: 'The sea', scene: 'sea', first: 'none',
    says: 'Fleets carry armies and guard trade. In battle you draw the course of each squadron, and it rows that way. Ram them in the side, or board them.',
    facts: ['Three kinds of ship with their own craft', 'Wind, oars and turning circles matter', 'Ships break, burn and can be taken'],
    hint: 'Press one of your squadrons and draw its way.',
    tries: [{ text: 'Pick a squadron', act: 'pick' }],
  },
];

/** The screen before the first stage: the question the game asks (Eric, Jan 1), and what the real ground gives each people. */
export const PREMISE = {
  asks: 'How would Iron Age civilizations work on the west coast of North America?',
  says: 'Keep the real mountains, rivers, soils and ores. Put legions, oared ships and caravans among them, and see who grows rich, who goes hungry and who has to go to war.',
  peoples: [
    { side: 'valley', home: 'The Central Valley and the bay', has: 'Grain, men and the best harbor', lacks: 'No tin for bronze' },
    { side: 'southland', home: 'The southern coast and desert', has: 'All of the tin, the most iron', lacks: 'Little grain or water' },
    { side: 'cascadia', home: 'Puget Sound and the Columbia', has: 'Timber, and ships built from it', lacks: 'Hardly any metal' },
    { side: 'basin', home: 'The high plains inland', has: 'Horses, copper and silver', lacks: 'No tin for bronze' },
  ],
  ends: 'The four peoples are invented. The land is real, and nobody has everything.',
} as const;
