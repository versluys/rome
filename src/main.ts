// Browser entry point. Vite bundles from here.
// The battle is the default page. `?view=map` opens the campaign map instead (issue #151). Each is
// loaded with a dynamic import, so the map page never loads the sim or battle scene and the battle
// never loads the map's code or data.
const view = new URLSearchParams(location.search).get('view');

if (view === 'map') {
  import('./render/map').then(m => m.startMapView()).catch(e => console.error('map view failed to start', e));
} else {
  Promise.all([import('./render'), import('./ui/aar')]).then(async ([render, aar]) => {
    await render.startBattleView();
    // The playtest briefing card and after-battle survey (issue #48). The battle view has
    // already shown its start screen by now; the survey watches it from outside src/render/.
    aar.initAar();
  }).catch(e => console.error('battle view failed to start', e));
}
