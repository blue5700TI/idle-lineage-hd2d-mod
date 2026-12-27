// 固定裝備、無同伴、開場滿能。只比較首發，不代表整場勝率。
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const iso = require('../rpg/iso-math.js');
const maps = require('../rpg/map-prototype.js');
const combat = require('../rpg/rpg-combat.js');
const toi = require('../rpg/rpg-toi.js');

const classes = ['royal', 'knight', 'elf', 'mage', 'dark', 'dragon', 'illusion', 'warrior'];
const stats = {
    lv: 84, hp: 3000, mhp: 3000, mp: 600, mmp: 600, ac: -95, mr: 110,
    meleeDmg: 85, rangedDmg: 85, meleeHit: 120, rangedHit: 120, extraDmg: 25,
    wpnDmgS: 24, wpnDmgL: 24, int: 35, itemSp: 28, magicDmg: 15,
    magicCrit: 25, magicCritDmg: 65, attackIntervalSec: 0.32
};
console.log('class,floor,meanDamage,breakPercent');
for (const cls of classes) {
    for (const bossId of toi.TOI_FLOOR_ORDER) {
        let damage = 0, breaks = 0;
        for (let seed = 1; seed <= 100; seed++) {
            const map = maps.createBossHallArena(bossId);
            const eng = combat.createCombatEngine({ iso, map, seed,
                playerStats: { ...stats, cls, isRanged: cls === 'elf' } });
            eng.setMap(map, null, { bossId, difficulty: 'authentic', formalMode: false });
            const boss = eng.state.mobs.find(m => m.role === 'boss');
            eng.player.u = boss.u + 1;
            eng.player.v = boss.v;
            const before = boss.hp;
            eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
            const result = eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
            if (!result.ok || boss.hp >= before) throw Error([cls, bossId, seed, result.reason].join('/'));
            damage += before - boss.hp;
            if (boss.partBreak.broken) breaks++;
        }
        console.log([cls, toi.TOI_FLOORS[bossId].floorLabel, Math.round(damage / 100), breaks].join(','));
    }
}
