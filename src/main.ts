// Browser entry point. Vite bundles from here.
// The battle is the default page. `?view=map` opens the campaign map instead (issue #151) and
// `?view=field` the battlefield viewer (issue #218). `?view=listen` is the sound listening page (#242).
// `/play` is the campaign (Phase 3, #248). Each is
// loaded with a dynamic import, so the map page never loads the sim or battle scene and the battle
// never loads the map's code or data. The battle's buttons and panels are put on the page by src/render/page/.
import { installTips } from './ui/tip';

// Before any page: its listeners come first (#300).
installTips();
const view = new URLSearchParams(location.search).get('view');

if (location.pathname.replace(/\/$/, '') === '/play') {
  import('./screens').then(m => m.startGame()).catch(e => console.error('the game failed to start', e));
} else if (view === 'map') {
  import('./render/map').then(m => m.startMapView()).catch(e => console.error('map view failed to start', e));
} else if (view === 'field') {
  import('./render/field').then(m => m.startFieldView()).catch(e => console.error('field view failed to start', e));
} else if (view === 'listen') {
  import('./audio/listen').then(m => m.startListenView()).catch(e => console.error('listening page failed to start', e));
} else {
  Promise.all([import('./render'), import('./ui/aar'), import('./render/page').then(p => p.mountBattlePage())]).then(async ([render, aar]) => {
    await render.startBattleView();
    // The playtest briefing card and after-battle survey (issue #48). The battle view has
    // already shown its start screen by now; the survey watches it from outside src/render/.
    aar.initAar();
  }).catch(e => console.error('battle view failed to start', e));
}
