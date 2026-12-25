import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

const checks = [
  {
    name: 'Sumo boost 0% -> 15% lockout & anti-spam cooldown enforced',
    run() {
      const src = read('src/sumo-arena/sumoPhysics.ts');
      if (!src.includes('BOOST_RECHARGE_MIN = 0.15')) {
        return 'Missing BOOST_RECHARGE_MIN = 0.15 in sumoPhysics.ts';
      }
      if (!src.includes('boostLockedOut')) {
        return 'Missing boostLockedOut state in sumoPhysics.ts';
      }
      if (!src.includes('BOOST_SPAM_COOLDOWN_S')) {
        return 'Missing BOOST_SPAM_COOLDOWN_S anti-spam cooldown in sumoPhysics.ts';
      }
      return null;
    },
  },
  {
    name: 'Mobile 3+ finger native multi-touch kept on Erovoutika wings, Sumo GRIP, and PhoneController',
    run() {
      const dock = read('src/soccer-arena/ErovoutikaSideDock.tsx');
      const sumo = read('src/sumo-arena/SumoBotGame.tsx');
      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      if (!dock.includes("addEventListener('touchstart'") || !dock.includes('passive: false')) {
        return 'ErovoutikaSideDock.tsx lost native non-passive touchstart listeners';
      }
      if (!sumo.includes('gripTouchIdsRef') || !sumo.includes("btn.addEventListener('touchstart'")) {
        return 'SumoBotGame.tsx GRIP button lost native multi-touch Set<Touch.identifier> handling';
      }
      if (!phone.includes('boostTouchIdsRef') || !phone.includes("boostBtn.addEventListener('touchstart'")) {
        return 'PhoneControllerPage.tsx lost native multi-touch Boost/Pad handling';
      }
      return null;
    },
  },
  {
    name: 'Mobile PVP Online remains enabled on Soccer and Sumo',
    run() {
      const soccer = read('src/pages/ERobotSoccerPage.tsx');
      const sumo = read('src/pages/ESumoPage.tsx');
      if (soccer.includes('PVP Online and Tournament require a desktop browser')) {
        return 'ERobotSoccerPage.tsx regressed mobile PVP Online block';
      }
      if (sumo.includes('PVP Online and Tournament require a desktop browser')) {
        return 'ESumoPage.tsx regressed mobile PVP Online block';
      }
      if (soccer.includes("publicChoice === 'queue' && !isMobileDevice")) {
        return 'ERobotSoccerPage.tsx still blocks queue on mobile devices';
      }
      return null;
    },
  },
  {
    name: 'Per-room player pause stays enabled on TournamentTeamPortal & MazeBotGame',
    run() {
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      const maze = read('src/maze-arena/MazeBotGame.tsx');
      if (portal.includes('allowPlayerPause: false')) {
        return 'TournamentTeamPortal.tsx regressed allowPlayerPause: false';
      }
      if (!maze.includes("L.run?.kind === 'practice' || L.run?.kind === 'tournament'")) {
        return 'MazeBotGame.tsx lost per-player tournament pause support';
      }
      return null;
    },
  },
  {
    name: 'MazeBot Role Chooser keeps solid opaque background (no 3D canvas bleed)',
    run() {
      const maze = read('src/maze-arena/MazeBotGame.tsx');
      if (maze.includes('fixed inset-0 z-30 flex flex-col overflow-y-auto bg-[#020408]/88')) {
        return 'MazeBotGame.tsx Role Chooser regressed to translucent bg-[#020408]/88';
      }
      return null;
    },
  },
  {
    name: 'No violet/lavender utility classes in primary Role Chooser pages (taste-skill)',
    run() {
      const files = [
        'src/pages/ERobotSoccerPage.tsx',
        'src/pages/ESumoPage.tsx',
      ];
      for (const f of files) {
        const src = read(f);
        if (/\b(?:bg|text|border|from|to|via)-(?:violet|purple)-\d{2,3}\b/.test(src)) {
          return `${f} contains forbidden violet/purple Tailwind class`;
        }
      }
      return null;
    },
  },
  {
    name: 'Failover host preserves READY phase and wires live controller status',
    run() {
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (portal.includes("snap.phase === 'READY' ? 'PLAYING'")) {
        return "TournamentTeamPortal.tsx regressed: forces snap.phase === 'READY' -> 'PLAYING' on failover";
      }
      if (/onStatus:\s*\(\)\s*=>\s*\{\s*\}/.test(portal)) {
        return 'TournamentTeamPortal.tsx regressed: failover host uses no-op onStatus: () => {}';
      }
      if (!portal.includes('setFailoverHostStatus') || !portal.includes('checkFailoverReadyGate')) {
        return 'TournamentTeamPortal.tsx lost live failoverHostStatus / checkFailoverReadyGate wiring';
      }
      const hasCountdownAutoTick =
        portal.includes('tournamentCountdown: nextCd') &&
        portal.includes('tournamentCountdown: null') &&
        portal.includes("tournamentStatus: 'STARTED'");
      if (!hasCountdownAutoTick) {
        return 'TournamentTeamPortal.tsx lost local tournamentCountdown auto-tick / clear logic for failover';
      }
      if (!portal.includes('destroy({ silent: true })') || !portal.includes('onHostReplaced')) {
        return 'TournamentTeamPortal.tsx lost silent failover handback on Management reopen';
      }
      const outcomeModal = read('src/soccer-arena/tournament/TournamentOutcomeBracketModal.tsx');
      if (outcomeModal.includes("outcome === 'win' && onEnterNextRoom")) {
        return 'TournamentOutcomeBracketModal.tsx regressed: hides Go to Next Room button on placement/consolation losses';
      }
      return null;
    },
  },
  {
    name: 'Soccer uses living 3D Championship Stadium (no flat static image wallpaper)',
    run() {
      const scene = read('src/soccer-arena/scene.ts');
      if (!scene.includes('buildChampionshipStadium') || !scene.includes('setCinematicOverride')) {
        return 'scene.ts missing 3D Championship Stadium or setCinematicOverride camera rig';
      }
      if (scene.includes('loadArenaBackdropImage')) {
        return 'scene.ts regressed to flat static loadArenaBackdropImage wallpaper';
      }
      return null;
    },
  },
  {
    name: 'Tekken cinematics, Ultron voice & 5s highlight replay wired across all 3 arenas + Tournament',
    run() {
      const files = [
        'src/soccer-arena/SoccerBotArena.tsx',
        'src/sumo-arena/SumoBotGame.tsx',
        'src/maze-arena/MazeBotGame.tsx',
        'src/soccer-arena/tournament/TournamentTeamPortal.tsx',
      ];
      for (const f of files) {
        const src = read(f);
        if (!src.includes('MatchBroadcastOverlay') || !src.includes('ReplayRingBuffer')) {
          return `${f} missing MatchBroadcastOverlay or ReplayRingBuffer integration`;
        }
      }
      const announcer = read('src/shared/cinematics/robotAnnouncer.ts');
      if (!announcer.includes('announceMatchOutcome') || !announcer.includes('announceFight')) {
        return 'robotAnnouncer.ts missing core Ultron voice announcer exports';
      }
      return null;
    },
  },
  {
    name: 'Management-close host_offline race guarded in cloudflare-relay and wirelessLink',
    run() {
      const relay = fs.readFileSync(path.resolve(root, '..', 'cloudflare-relay', 'src', 'index.ts'), 'utf8');
      if (!relay.includes('getWebSockets("host").filter((s) => s !== ws)')) {
        return 'cloudflare-relay/src/index.ts missing remaining-host guard before host_offline broadcast';
      }
      const link = read('src/soccer-arena/wirelessLink.ts');
      if (!link.includes('lastHostOnlineAt') || !link.includes('lastHostPacketAt')) {
        return 'wirelessLink.ts missing host_offline ping-probe debounce immunity';
      }
      return null;
    },
  },
  {
    name: 'Single Elimination bracket type strictly scoped to Soccer & Sumo (excluded from MazeBot)',
    run() {
      const hub = read('src/soccer-arena/tournament/TournamentHubPage.tsx');
      const types = read('src/soccer-arena/tournament/tournamentTypes.ts');
      if (!types.includes("export type TournamentBracketType = 'single-elimination' | 'placement'")) {
        return 'tournamentTypes.ts missing TournamentBracketType union export';
      }
      if (!hub.includes("activeGameType === 'soccer' || activeGameType === 'sumo'")) {
        return 'TournamentHubPage.tsx missing Soccer/Sumo guard on Single Elimination UI';
      }
      return null;
    },
  },
  {
    name: 'All 3D arenas reuse singleton DRACOLoader/GLB cache (zero WebAssembly OOM)',
    run() {
      const files = [
        'src/soccer-arena/scene.ts',
        'src/sumo-arena/sumoScene.ts',
        'src/maze-arena/mazeScene.ts',
      ];
      for (const f of files) {
        const src = read(f);
        if (!src.includes('loadCachedGlbScene') || src.includes('new DRACOLoader(')) {
          return `${f} must use loadCachedGlbScene instead of per-mount new DRACOLoader()`;
        }
      }
      return null;
    },
  },
];

let failed = 0;
for (const c of checks) {
  const err = c.run();
  if (err) {
    failed += 1;
    console.error(`FAIL  ${c.name}\n      -> ${err}`);
  } else {
    console.log(`PASS  ${c.name}`);
  }
}

if (failed > 0) {
  console.error(`\n${failed} invariant check(s) failed.`);
  process.exit(1);
}
console.log(`\nAll ${checks.length} deterministic invariant checks passed.`);
