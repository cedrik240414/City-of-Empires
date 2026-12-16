// Globaler Spielzustand – wird von allen Modulen geteilt
export const G = {
  scene: null, camera: null, renderer: null,
  world: null, player: null, hud: null, audio: null, effects: null, input: null,
  npcs: null, traffic: null, police: null, missions: null,
  vehicles: [], characters: [],
  time: 9 * 60, // Spielzeit in Minuten (0..1440)
  timeScale: 1, // Spielminuten pro Echtsekunde
  elapsed: 0,
  paused: true,
  quality: 'high',
  wanted: 0, wantedHeat: 0, lastSeenByPolice: 0,
  money: 2500,
  stats: { kills: 0, shots: 0, cars: 0 },
};
