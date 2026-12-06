// Browser entry point. Vite bundles from here.
import { startBattleView } from './render';
import { initAar } from './ui/aar';

startBattleView();
// The playtest briefing card and after-battle survey (issue #48). The battle view has
// already shown its start screen by now; the survey watches it from outside src/render/.
initAar();
