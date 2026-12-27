import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const RPG_SCENE_JS_FILES = [
    'rpg/rpg-scene.js',
    'rpg/rpg-scene-data.js',
    'rpg/rpg-scene-hud.js',
    'rpg/rpg-scene-hall-modal.js',
    'rpg/rpg-scene-report.js',
    'rpg/rpg-scene-dps.js',
    'rpg/rpg-scene-chronicle.js',
    'rpg/rpg-scene-assets.js',
    'rpg/rpg-scene-renderer.js',
    'rpg/rpg-scene-entities.js',
    'rpg/rpg-scene-vfx.js'
];

export const RPG_SCENE_ALL_FILES = [
    ...RPG_SCENE_JS_FILES,
    'styles/rpg-scene.css'
];

export function readRpgSceneBundleSource() {
    return RPG_SCENE_ALL_FILES
        .map((rel) => readFileSync(join(ROOT, rel), 'utf8'))
        .join('\n');
}
