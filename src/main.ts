// Browser entry point. Vite bundles from here.
import './render/battle-view';
import { initAar } from './ui/aar';

// The playtest briefing card and after-battle survey (issue #48). The battle view has
// already shown its start screen by now; the survey watches it from outside src/render/.
initAar();
