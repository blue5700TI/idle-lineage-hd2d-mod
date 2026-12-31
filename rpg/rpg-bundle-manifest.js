/**
 * rpg/rpg-bundle-manifest.js — 自動產生之預烘焙多圖集與原廠天堂 8 向精靈常數（勿手改）
 */
(function (root) {
    'use strict';
    root.MOD_RPG_BUNDLES = {
        bootPng: 'rpg/rpg-boot-bundle.png?v=4f12937d91',
        bootJson: 'rpg/rpg-boot-bundle.json?v=d24fa356c0',
        extraPng: 'rpg/rpg-extra-bundle.png?v=44b86fcd9a',
        extraJson: 'rpg/rpg-extra-bundle.json?v=dc5d68c5f5',
        zoneTi2fPng: 'rpg/rpg-zone-ti2f-bundle.png?v=fb09883e6e',
        zoneTi2fJson: 'rpg/rpg-zone-ti2f-bundle.json?v=1dbbb9185b',
        companionsPng: 'rpg/rpg-companions-bundle.png?v=3d3225bf73',
        companionsJson: 'rpg/rpg-companions-bundle.json?v=ecc916b1d6',
        zoneBossPng: 'rpg/rpg-zone-boss-bundle.png?v=0d54030ed3',
        zoneBossJson: 'rpg/rpg-zone-boss-bundle.json?v=e17f183a73',
                        arenaBackdrops: {"blackelder":"rpg/arenas/arena_blackelder.jpg?v=fe49487a78","baphomet":"rpg/arenas/arena_baphomet.jpg?v=89cc59f34f","dk":"rpg/arenas/arena_dk.jpg?v=8e8b77bf53","kurt":"rpg/arenas/arena_kurt.jpg?v=7fe520a25f","giltas":"rpg/arenas/arena_giltas.jpg?v=ccdc3510cd","antaras":"rpg/arenas/arena_antaras.jpg?v=015cf65ae2","fafurion":"rpg/arenas/arena_fafurion.jpg?v=330e15f465","lindvior":"rpg/arenas/arena_lindvior.jpg?v=64fcbf01c7","valakas":"rpg/arenas/arena_valakas.jpg?v=363a14c331","toi_hall":"rpg/arenas/arena_toi_hall.jpg?v=02a6d3fcdc","toi_summit":"rpg/arenas/arena_toi_summit.jpg?v=toi500","kent_siege":"rpg/arenas/arena_kent_siege.jpg?v=499e7bbeac","windwood_siege":"rpg/arenas/arena_windwood_siege.jpg?v=e7d0e76725"},
        phaserUrl: 'vendor/phaser.min.js?v=3.87.0',
        dkSpec: { idle: 6, walk: 4, atk: 6, sk: 7, hurt: 2, death: 5, deathBundle: 'zoneBoss' },
        sprUnits: {"石頭高崙":{"prefix":"golem8","idle":2,"walk":4,"atk":6,"sk":6,"skTag":"atk","hurt":1,"death":4,"bundle":"boot"},"夏洛伯":{"prefix":"shelob8","idle":2,"walk":4,"atk":4,"sk":4,"skTag":"atk","hurt":1,"death":4,"bundle":"boot"},"骷髏弓箭手":{"prefix":"skelarch8","idle":2,"walk":4,"atk":4,"sk":4,"skTag":"sk","hurt":1,"death":4,"bundle":"boot"},"巴風特":{"prefix":"bapho8","idle":2,"walk":4,"atk":5,"sk":5,"skTag":"sk","hurt":1,"death":5,"deathBundle":"zoneTi2f","bundle":"extra"},"思克巴":{"prefix":"succ8","idle":2,"walk":4,"atk":5,"sk":5,"skTag":"sk","hurt":1,"death":0,"bundle":"extra"},"黑騎士":{"prefix":"darkk8","idle":2,"walk":4,"atk":5,"sk":4,"skTag":"sk","hurt":1,"death":5,"deathBundle":"zoneBoss","bundle":"extra"},"黑長者":{"prefix":"blackelder8","idle":3,"walk":4,"atk":6,"sk":5,"skTag":"sk","hurt":0,"death":7,"deathSharedDir":true,"deathBundle":"zoneBoss","bundle":"zoneBoss"},"長老":{"prefix":"elder8","idle":2,"walk":4,"atk":4,"sk":5,"skTag":"sk","hurt":0,"death":4,"bundle":"zoneBoss"},"克特":{"prefix":"kurt8","idle":2,"walk":4,"atk":4,"sk":6,"skTag":"sk","hurt":1,"death":4,"bundle":"zoneBoss"},"骷髏斧手":{"prefix":"skelaxe8","idle":2,"walk":4,"atk":5,"sk":5,"skTag":"atk","hurt":1,"death":4,"bundle":"zoneTi2f"},"骷髏槍兵":{"prefix":"skelspear8","idle":2,"walk":4,"atk":5,"sk":5,"skTag":"atk","hurt":1,"death":4,"bundle":"zoneTi2f"},"史巴托":{"prefix":"spartoi8","idle":3,"walk":4,"atk":4,"sk":4,"skTag":"atk","hurt":1,"death":4,"bundle":"zoneTi2f"},"人形殭屍":{"prefix":"zombie8","idle":2,"walk":6,"atk":4,"sk":4,"skTag":"atk","hurt":1,"death":4,"bundle":"zoneTi2f"}}
    };
})(typeof globalThis !== 'undefined' ? globalThis : window);
