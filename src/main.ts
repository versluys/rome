// Browser entry point. Vite bundles from here.
// The root is the main menu, and the campaign opens from it (Phase 3, #248). `/battle` is the sandbox battle, `?view=map` the
// campaign map (issue #151), `?view=field` the battlefield viewer (issue #218), `/naval` the naval test battle (#379) `/tour` the highlight reel (#441) and `?view=listen` the sound listening page (#242).
// `pageAt` reads the address. Each page is
// loaded with a dynamic import, so the map page never loads the sim or battle scene and the battle
// never loads the map's code or data. The battle's buttons and panels are put on the page by src/render/page/.
import { pageAt } from './page';
import { installTips } from './ui/tip';

// Before any page: its listeners come first (#300).
installTips();
const page = pageAt(location.pathname, location.search);

if (page === 'menu') {
  import('./screens').then(m => m.startGame()).catch(e => console.error('the game failed to start', e));
} else if (page === 'map') {
  import('./render/map').then(m => m.startMapView()).catch(e => console.error('map view failed to start', e));
} else if (page === 'field') {
  import('./render/field').then(m => m.startFieldView()).catch(e => console.error('field view failed to start', e));
} else if (page === 'naval') {
  import('./render/naval').then(m => m.startNavalView()).catch(e => console.error('naval battle failed to start', e));
} else if (page === 'tour') {
  import('./tour').then(m => m.startTour()).catch(e => console.error('the highlight reel failed to start', e));
} else if (page === 'listen') {
  import('./audio/listen').then(m => m.startListenView()).catch(e => console.error('listening page failed to start', e));
} else {
  document.title = 'Rome USA: Battle Sandbox';
  Promise.all([import('./render'), import('./ui/aar'), import('./render/page').then(p => p.mountBattlePage())]).then(async ([render, aar]) => {
    await render.startBattleView();
    // The playtest briefing card and after-battle survey (issue #48). The battle view has
    // already shown its start screen by now; the survey watches it from outside src/render/.
    aar.initAar();
  }).catch(e => console.error('battle view failed to start', e));
}
