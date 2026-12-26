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
  {
    name: 'All 22 Tekken-Ultron B2 announcer MP3 clips exist and load via BASE_URL',
    run() {
      const expected = [
        'get-ready', 'ready', 'fight', 'you-win', 'you-lose', 'next-battle',
        'elimination', 'quarterfinal', 'semifinal', 'grand-final',
        'fight-3rd', 'fight-5th', 'fight-7th',
        'round-1', 'round-2', 'round-3', 'round-4', 'final-round',
        'go', 'maze-start', 'finish', 'champion',
      ];
      for (const key of expected) {
        const fp = path.join(root, 'public', 'audio', 'announcer', `${key}.mp3`);
        if (!fs.existsSync(fp) || fs.statSync(fp).size < 5000) {
          return `Missing or empty announcer clip: public/audio/announcer/${key}.mp3`;
        }
      }
      const announcer = read('src/shared/cinematics/robotAnnouncer.ts');
      if (!announcer.includes('import.meta.env.BASE_URL') || !announcer.includes('preloadRobotAnnouncerClips')) {
        return 'robotAnnouncer.ts must resolve MP3 clips via import.meta.env.BASE_URL and preload them';
      }
      return null;
    },
  },
  {
    name: 'Tekken 8 Barlow Condensed font loaded & zero legacy 3-2-1 kickoff boxes remain',
    run() {
      for (const html of ['index.html', 'soccer.html', 'sumo.html', 'maze.html']) {
        if (!read(html).includes('Barlow+Condensed')) {
          return `${html} missing Barlow Condensed Google Font for Tekken typography`;
        }
      }
      const overlay = read('src/shared/cinematics/MatchBroadcastOverlay.tsx');
      if (!overlay.includes('Barlow Condensed')) {
        return 'MatchBroadcastOverlay.tsx must use Barlow Condensed Tekken font';
      }
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (portal.includes('Match Kickoff')) {
        return 'TournamentTeamPortal.tsx still renders legacy Match Kickoff 3-2-1 overlay';
      }
      const sumo = read('src/sumo-arena/SumoBotGame.tsx');
      if (sumo.includes('Get set for 3 · 2 · 1')) {
        return 'SumoBotGame.tsx still renders legacy 3-2-1 countdown box';
      }
      return null;
    },
  },
  {
    name: 'Screen Settings expose Team Name & Car Color (Body + Arm) across Soccer, Sumo, MazeBot & Tournament',
    run() {
      const modal = read('src/shared/GameSettingsMenuModal.tsx');
      if (!modal.includes('onTeamNameChange') || !modal.includes('ColorWheelPicker')) {
        return 'GameSettingsMenuModal.tsx missing Team Name input or ColorWheelPicker';
      }
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (!portal.includes('portal-settings-team-name') || !portal.includes('updateSlotProfile')) {
        return 'TournamentTeamPortal.tsx Settings modal missing Team Name / Car Color sync';
      }
      return null;
    },
  },
  {
    name: 'Placeholder team names (HOME/AWAY/TBD/BYE) never overwrite 1v1 player slots or trap rooms in BYE/Open Slot',
    run() {
      const types = read('src/soccer-arena/tournament/tournamentTypes.ts');
      if (!types.includes("isPlaceholderTeamName(rawHome) || rawHome === 'BYE'")) {
        return 'tournamentTypes.ts register1v1InstantMatch missing placeholder guard';
      }
      const hub = read('src/soccer-arena/tournament/TournamentHubPage.tsx');
      if (!hub.includes('currentSideIsOpenOrBye') || !hub.includes('bothSidesNowFilled')) {
        return 'TournamentHubPage.tsx onProfileChange missing open/BYE slot claim guard';
      }
      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      if (!phone.includes('sanitizeGroupName')) {
        return 'PhoneControllerPage.tsx missing placeholder groupName sanitizer';
      }
      return null;
    },
  },
  {
    name: 'Tournament deletion & player removal propagate end-to-end into PC & Phone global notice modals',
    run() {
      const engine = read('src/soccer-arena/tournament/tournamentEngine.ts');
      const deleteFnIdx = engine.indexOf('export function deleteTournamentSlot(');
      if (deleteFnIdx < 0) {
        return 'tournamentEngine.ts missing deleteTournamentSlot export';
      }
      const deleteFnBody = engine.slice(deleteFnIdx);
      const deletedSlotMatches = deleteFnBody.match(/deletedSlotId:\s*targetSlotId/g) ?? [];
      const disconnectReasonMatches = deleteFnBody.match(/disconnectAllReason:/g) ?? [];
      if (deletedSlotMatches.length < 2 || disconnectReasonMatches.length < 2) {
        return 'tournamentEngine.ts deleteTournamentSlot must set deletedSlotId and disconnectAllReason in both single-slot and multi-slot branches';
      }

      const hub = read('src/soccer-arena/tournament/TournamentHubPage.tsx');
      const delSlotIdx = hub.indexOf('const handleDeleteTournamentSlot');
      const delSlotBody = delSlotIdx >= 0 ? hub.slice(delSlotIdx, delSlotIdx + 2600) : '';
      const notifyIdx = delSlotBody.indexOf('notifyRoomDeleted(');
      const destroyIdx = delSlotBody.indexOf('.destroy()');
      if (notifyIdx < 0 || destroyIdx < 0 || notifyIdx > destroyIdx) {
        return 'TournamentHubPage.tsx handleDeleteTournamentSlot must call notifyRoomDeleted before destroying room hosts';
      }

      const clearSlotIdx = hub.indexOf('const clearTeamSlotToTbd');
      const clearSlotBody = clearSlotIdx >= 0 ? hub.slice(clearSlotIdx, clearSlotIdx + 2600) : '';
      if (
        !clearSlotBody.includes('deletedRoomNoticeRef.current =') ||
        !clearSlotBody.includes('reason: disconnectMsg') ||
        !clearSlotBody.includes('disconnectSlot(s, disconnectMsg)')
      ) {
        return 'TournamentHubPage.tsx clearTeamSlotToTbd must set deletedRoomNoticeRef with reason and call disconnectSlot(s, disconnectMsg)';
      }

      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (
        !portal.includes('deletedNotice.reason ||') ||
        !portal.includes('setRoomDeletedNotice(noticeMsg)') ||
        !portal.includes('Tournament Has Been Deleted') ||
        !portal.includes('You Were Removed from the Match')
      ) {
        return 'TournamentTeamPortal.tsx missing global roomDeletedNotice modal handling for tournament deletion and player removal';
      }

      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      const noticeReturnIdx = phone.indexOf('if (roomDeletedNotice) {');
      const setupReturnIdx = phone.indexOf('if (!keepControllerShell) {');
      if (
        !phone.includes("msgLower.includes('removed')") ||
        !phone.includes("setRoomDeletedNotice(") ||
        !phone.includes('Tournament Has Been Deleted') ||
        !phone.includes('You Were Removed from the Match') ||
        noticeReturnIdx < 0 ||
        setupReturnIdx < 0 ||
        noticeReturnIdx > setupReturnIdx
      ) {
        return 'PhoneControllerPage.tsx must render roomDeletedNotice BEFORE if (!keepControllerShell) so disconnected kicks always show the modal';
      }
      return null;
    },
  },
  {
    name: 'Replay camera shake suppressed (soccer + sumo) and replays interpolate at render rate (no 30Hz stepping)',
    run() {
      const scene = read('src/soccer-arena/scene.ts');
      if (!/override\.mode === 'highlight_track' \|\| override\.mode === 'winner_closeup'/.test(scene)) {
        return "scene.ts must define suppressReplayShake for 'highlight_track' || 'winner_closeup' overrides";
      }
      if (!/!suppressReplayShake && cameraTrauma > 0\.005/.test(scene)) {
        return 'scene.ts replay camera must skip cameraTrauma shake while suppressReplayShake is set';
      }
      if (!/if \(isReplayOrCloseup\) \{\s*cameraTrauma = 0;/.test(scene)) {
        return 'scene.ts must zero cameraTrauma accumulation during highlight_track / winner_closeup';
      }
      const sumoScene = read('src/sumo-arena/sumoScene.ts');
      if (
        !/cinematicOverride\?\.mode === 'highlight_track' \|\|\s*cinematicOverride\?\.mode === 'winner_closeup'/.test(
          sumoScene,
        ) ||
        !/!suppressReplayShake && state\.shakeIntensity > 0\.002/.test(sumoScene)
      ) {
        return 'sumoScene.ts must suppress state.shakeIntensity camera shake during highlight_track / winner_closeup';
      }
      const types = read('src/shared/cinematics/matchBroadcastTypes.ts');
      if (
        !/export function sampleReplayFramePair</.test(types) ||
        !/export function lerpAngle\(/.test(types)
      ) {
        return 'matchBroadcastTypes.ts must export sampleReplayFramePair and lerpAngle';
      }
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (!portal.includes('sampleReplayFramePair(') || !portal.includes('lerpAngle(')) {
        return 'TournamentTeamPortal.tsx end_highlight replay must interpolate via sampleReplayFramePair + lerpAngle';
      }
      if (portal.includes('sampleReplayFrameAt(')) {
        return 'TournamentTeamPortal.tsx regressed to stepped 30Hz sampleReplayFrameAt replay sampling';
      }
      return null;
    },
  },
  {
    name: 'Soccer goalposts are solid (resolved before goal scoring) and C-arm uses continuous capsule collision',
    run() {
      const src = read('src/soccer-arena/physics.ts');
      if (!/const GOAL_POST_RADIUS = /.test(src)) {
        return 'physics.ts missing GOAL_POST_RADIUS constant';
      }
      if (!/function resolveSegmentBallCollision\(/.test(src)) {
        return 'physics.ts missing continuous segment/capsule resolveSegmentBallCollision';
      }
      if (!/resolveSegmentBallCollision\(\s*ax,/.test(src)) {
        return 'physics.ts C-arm rails must collide through resolveSegmentBallCollision (continuous capsule)';
      }
      const guardFn = src.indexOf('function enforceBallArenaAndGoalposts(');
      const guardBody = guardFn >= 0 ? src.slice(guardFn, src.indexOf('function stepBallPhysics(')) : '';
      if (!/resolveCircleBallCollision\(\s*px,\s*pz,\s*GOAL_POST_RADIUS/.test(guardBody)) {
        return 'physics.ts enforceBallArenaAndGoalposts must resolve all 4 solid goalposts with GOAL_POST_RADIUS';
      }
      const stepIdx = src.indexOf('function stepBallPhysics(');
      const stepBody = stepIdx >= 0 ? src.slice(stepIdx, src.indexOf('export interface StepMatchPhysicsOptions')) : '';
      const enforceIdx = stepBody.indexOf('enforceBallArenaAndGoalposts(');
      const scoreIdx = stepBody.indexOf("return 'home'");
      if (enforceIdx < 0 || scoreIdx < 0 || enforceIdx > scoreIdx) {
        return 'physics.ts stepBallPhysics must call enforceBallArenaAndGoalposts BEFORE goal-scoring checks';
      }
      return null;
    },
  },
  {
    name: 'Every bracket surface reuses Management-style bracket; Finished tournaments never show Active',
    run() {
      const bracket = read('src/soccer-arena/tournament/ManagementStyleBracket.tsx');
      if (!bracket.includes('<BracketConnectorOverlay') || !bracket.includes('isGrandFinalNode')) {
        return 'ManagementStyleBracket.tsx must render BracketConnectorOverlay and classify Grand Final';
      }
      if (!/if \(isGrandFinalNode\(node\)\) return false;/.test(bracket)) {
        return 'ManagementStyleBracket.tsx isConsolationPlacementNode must exclude Grand Final from the placement strip';
      }
      const consumers = [
        'src/shared/PlayerHistoryModal.tsx',
        'src/soccer-arena/tournament/TournamentOutcomeBracketModal.tsx',
        'src/soccer-arena/tournament/PlayerBracketHub.tsx',
        'src/soccer-arena/tournament/TournamentTeamPortal.tsx',
      ];
      for (const f of consumers) {
        const src = read(f);
        if (!src.includes("ManagementStyleBracket'") || !src.includes('<ManagementStyleBracket')) {
          return `${f} must import and render <ManagementStyleBracket />`;
        }
      }
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (portal.includes('grid grid-cols-1 gap-4 md:grid-cols-3')) {
        return 'TournamentTeamPortal.tsx regressed to the legacy 3-column bracket grid';
      }
      for (const f of ['src/pages/ERobotSoccerPage.tsx', 'src/pages/ESumoPage.tsx']) {
        const src = read(f);
        if (!src.includes("entryModalTab === 'finished'") || !src.includes('completed room')) {
          return `${f} must derive isFinishedTab and show completed rooms for finished tournaments`;
        }
        const activeBadge = src.search(/^\s*Active\s*$/m);
        if (activeBadge >= 0 && !src.slice(Math.max(0, activeBadge - 900), activeBadge).includes('isFinishedTab')) {
          return `${f} Active badge must be guarded by isFinishedTab`;
        }
        const activeRooms = src.indexOf("'active room'");
        if (activeRooms >= 0 && !src.slice(Math.max(0, activeRooms - 2000), activeRooms).includes('isFinishedTab')) {
          return `${f} "active rooms" label must be guarded by isFinishedTab`;
        }
      }
      return null;
    },
  },
  {
    name: 'Next-round / placement rooms never auto-start before click + READY; outcome modal is widescreen with Ranking & History',
    run() {
      const hub = read('src/soccer-arena/tournament/TournamentHubPage.tsx');
      if (!/const wasAlreadyLive\s*=/.test(hub)) {
        return 'TournamentHubPage.tsx ensureRoomRuntime must define wasAlreadyLive before shouldAutoResumeLive';
      }
      if (!/const shouldAutoResumeLive\s*=[\s\S]{0,240}wasAlreadyLive/.test(hub)) {
        return 'TournamentHubPage.tsx shouldAutoResumeLive must require wasAlreadyLive so brand-new next rooms never spawn in PLAYING';
      }
      if (!/const loserDestAllCpu\s*=/.test(hub) || !/const destAllCpu\s*=/.test(hub)) {
        return 'TournamentHubPage.tsx handleMatchComplete must gate scheduleAutoStartIfReady on allCpu for destination rooms';
      }

      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      if (!phone.includes('pendingNextRoomConnectRef') || !phone.includes('Boolean(outcomeModal)')) {
        return 'PhoneControllerPage.tsx must defer next-room socket connect via pendingNextRoomConnectRef and keep controller shell mounted while outcomeModal is open';
      }
      if (!phone.includes('onViewRankingHistory={() => {')) {
        return 'PhoneControllerPage.tsx must wire onViewRankingHistory on TournamentOutcomeBracketModal';
      }

      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (!portal.includes('awaitingNextRoomConfirm') || !portal.includes('subscriptionRoomCode')) {
        return 'TournamentTeamPortal.tsx must hold subscriptionRoomCode via awaitingNextRoomConfirm until user clicks Go to Next Room';
      }
      if (!portal.includes('snapWasActiveMatch')) {
        return 'TournamentTeamPortal.tsx promoteToFailoverHost must guard fresh next-room snapshots with snapWasActiveMatch so READY is required';
      }

      const bracket = read('src/soccer-arena/tournament/ManagementStyleBracket.tsx');
      if (!bracket.includes('flex min-h-full w-max min-w-full items-center justify-center')) {
        return 'ManagementStyleBracket.tsx must use safe w-max min-w-full min-h-full centering (never m-auto top/left clipping)';
      }

      const modal = read('src/soccer-arena/tournament/TournamentOutcomeBracketModal.tsx');
      if (!modal.includes('max-w-5xl') || !modal.includes('View Ranking &amp; History') || !modal.includes('onViewRankingHistory')) {
        return 'TournamentOutcomeBracketModal.tsx must use widescreen framing and expose View Ranking & History action';
      }
      if (/border-2 border-rose-500\/80/.test(modal)) {
        return 'TournamentOutcomeBracketModal.tsx must not use the boxy neon red border-2 border-rose-500/80 frame';
      }
      return null;
    },
  },
  {
    name: 'Fullscreen wraps all modals, Phone Go-to-Next-Room syncs PC & stays mounted, mobile bracket supports pinch-zoom+Fit without clipping, and E-Sumo matches Soccer 1:1',
    run() {
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (!portal.includes('const portalRootRef = useRef<HTMLDivElement>(null)') || !portal.includes('ref={portalRootRef}')) {
        return 'TournamentTeamPortal.tsx must attach portalRootRef to the outer root wrapping arena + modals';
      }
      if (!portal.includes('portalRootRef.current ?? duelArenaWrapRef.current')) {
        return 'TournamentTeamPortal.tsx handleToggleDuelFullscreen must fullscreen portalRootRef so modals appear on top of fullscreen';
      }
      if (!portal.includes('enterNextRoomFromOutcome') || !portal.includes('connectedSlotsByMatchId')) {
        return 'TournamentTeamPortal.tsx must auto-enter next room on PC when player phone connects via connectedSlotsByMatchId / failoverHostStatus';
      }
      if (!portal.includes('if (snap && snapWasActiveMatch)')) {
        return 'TournamentTeamPortal.tsx E-Sumo failover hydration must guard fresh rooms with snapWasActiveMatch';
      }

      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      if (!phone.includes("anyModalOpen ? 'touch-auto' : 'touch-none'")) {
        return 'PhoneControllerPage.tsx must switch touch-none -> touch-auto when anyModalOpen so bracket scroll and pinch-zoom work on phones';
      }
      if (!phone.includes("connStateRef.current = 'connecting'") || !phone.includes('transferInFlightRef.current = true')) {
        return 'PhoneControllerPage.tsx onEnterNextRoom must set connecting/reconnecting BEFORE clearing outcomeModal so controller never drops to Setup';
      }

      const bracket = read('src/soccer-arena/tournament/ManagementStyleBracket.tsx');
      if (!bracket.includes('e.touches.length !== 2') || !bracket.includes('computeFitZoom') || !bracket.includes('Fit entire bracket to screen')) {
        return 'ManagementStyleBracket.tsx must support 2-finger pinch-to-zoom and autoFit/Fit button';
      }
      if (bracket.includes('absolute bottom-2 right-2')) {
        return 'ManagementStyleBracket.tsx zoom bar must be a dedicated non-overlapping shrink-0 footer strip (not floating over Placement Matches)';
      }

      const modal = read('src/soccer-arena/tournament/TournamentOutcomeBracketModal.tsx');
      if (modal.includes('min-h-[240px]') || modal.includes('sm:min-h-[340px]')) {
        return 'TournamentOutcomeBracketModal.tsx must use min-h-0 flex-1 (never hardcoded min-h that clips Placement Matches on landscape phones)';
      }
      if (!modal.includes('autoFit')) {
        return 'TournamentOutcomeBracketModal.tsx must pass autoFit to ManagementStyleBracket';
      }

      const hub = read('src/soccer-arena/tournament/TournamentHubPage.tsx');
      if (!hub.includes('connectedSlotsByMatchId') || !hub.includes('hasSumoHumanConnected')) {
        return 'TournamentHubPage.tsx must broadcast connectedSlotsByMatchId and gate E-Sumo POSITIONING on hasSumoHumanConnected || allSumoCpu';
      }
      if (!hub.includes("resetSumoRound(loserDestRt.sumoMatch, 'READY')")) {
        return 'TournamentHubPage.tsx handleMatchComplete must reset loserDestRt.sumoMatch to READY for E-Sumo placement parity';
      }
      return null;
    },
  },
  {
    name: 'Cinematic auto-transitioning bracket camera, continuous fullscreen, Failover live opponent sync, and Phone stay-in-controller exits (Soccer + E-Sumo)',
    run() {
      const forbiddenTokens = /backdrop-blur|\b(?:bg|text|border|from|to|via)-(?:violet|purple|indigo|fuchsia)-\d{2,3}\b/;

      const bracket = read('src/soccer-arena/tournament/ManagementStyleBracket.tsx');
      if (
        !bracket.includes('cameraFocusMatchId?: string | null') ||
        !bracket.includes('animateResultMatchId?: string | null') ||
        !bracket.includes('pulseDestMatchId?: string | null')
      ) {
        return 'ManagementStyleBracket.tsx missing cinematic cameraFocusMatchId / animateResultMatchId / pulseDestMatchId props';
      }
      if (
        !bracket.includes('@keyframes msbWinGlow') ||
        !bracket.includes('@keyframes msbLoseImpact') ||
        !bracket.includes('@keyframes msbDestHaloEmerald')
      ) {
        return 'ManagementStyleBracket.tsx missing emerald Win / crimson Lose / destination halo reveal FX keyframes';
      }
      if (forbiddenTokens.test(bracket)) {
        return 'ManagementStyleBracket.tsx contains forbidden backdrop-blur or violet/purple/indigo/fuchsia class';
      }

      const modal = read('src/soccer-arena/tournament/TournamentOutcomeBracketModal.tsx');
      if (
        !modal.includes('autoTransition?: boolean') ||
        !modal.includes('pauseAutoTransition?: boolean') ||
        !modal.includes('isFullscreen?: boolean')
      ) {
        return 'TournamentOutcomeBracketModal.tsx missing autoTransition / pauseAutoTransition / isFullscreen props';
      }
      if (
        !modal.includes("'spotlight-result'") ||
        !modal.includes("'slide-next'") ||
        !modal.includes("'fade-enter'") ||
        !modal.includes('enteredNextRoomRef') ||
        !modal.includes('onEnterNextRoomRef.current?.()')
      ) {
        return 'TournamentOutcomeBracketModal.tsx missing 3-beat spotlight-result -> slide-next -> fade-enter auto-transition to onEnterNextRoom';
      }
      if (forbiddenTokens.test(modal)) {
        return 'TournamentOutcomeBracketModal.tsx contains forbidden backdrop-blur or violet/purple/indigo/fuchsia class';
      }

      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (
        !portal.includes('failoverTeamNamesRef') ||
        !portal.includes('failoverMetaRef') ||
        !portal.includes('r.hidden = false') ||
        !portal.includes('sm.bots[0].name = resolvedHome') ||
        !portal.includes('sm.bots[1].name = resolvedAway')
      ) {
        return 'TournamentTeamPortal.tsx missing live opponent/CPU failover sync across Soccer (robots hidden=false) and Sumo (bots[0/1])';
      }
      if (
        !portal.includes('isFullscreen={duelFullscreen}') ||
        !portal.includes('autoTransition={pcOutcomeModal.outcome === \'win\' || pcOutcomeModal.hasMoreFights}') ||
        !portal.includes('pauseAutoTransition={bracketModalOpen || playerHistoryOpen}')
      ) {
        return 'TournamentTeamPortal.tsx missing continuous fullscreen or autoTransition/pauseAutoTransition wiring on TournamentOutcomeBracketModal';
      }

      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      const noticeStart = phone.indexOf('if (roomDeletedNotice) {');
      const noticeEnd = phone.indexOf('if (!keepControllerShell) {');
      const noticeBlock =
        noticeStart >= 0 && noticeEnd > noticeStart ? phone.slice(noticeStart, noticeEnd) : '';
      if (
        !noticeBlock.includes('Back to Controller') ||
        !noticeBlock.includes('handleLeaveToSetup()') ||
        noticeBlock.includes('onBackToChooser(') ||
        noticeBlock.includes('soccer.html')
      ) {
        return 'PhoneControllerPage.tsx roomDeletedNotice/modeSwitchedNotice must return to Phone Controller Setup (Back to Controller / handleLeaveToSetup) and never redirect to landing/chooser';
      }
      if (phone.includes('onBackToChooser(')) {
        return 'PhoneControllerPage.tsx must not invoke onBackToChooser() on controller exits';
      }
      if (
        !phone.includes('}, [keepControllerShell, requestLandscapeFullscreen]);') ||
        !phone.includes('isFullscreen={isFullscreen}') ||
        !phone.includes("autoTransition={outcomeModal.outcome === 'win' || Boolean(outcomeModal.hasNextRoom)}") ||
        !phone.includes('pauseAutoTransition={phoneHistoryOpen}')
      ) {
        return 'PhoneControllerPage.tsx missing continuous keepControllerShell fullscreen or autoTransition/pauseAutoTransition/isFullscreen wiring';
      }
      return null;
    },
  },
  {
    name: 'Slow-mo 8s final replay, paced 2s READY + 1s FIGHT intros, 5s VS face-off, 3-tier Champion Podium, zoom-locked modals, GF Gold/Red styling + reconciliation, Spectator broadcast, and Practice Ready Color Wheel (Soccer + E-Sumo 1:1)',
    run() {
      const forbiddenTokens =
        /backdrop-blur|\b(?:bg|text|border|from|to|via|ring|shadow|decoration)-(?:violet|purple|indigo|fuchsia)(?:-\d{2,3})?\b/;

      // 1. Slow-mo replay math + paced 2.0s READY / 1.0s FIGHT broadcast timings + physics sync
      const bcTypes = read('src/shared/cinematics/matchBroadcastTypes.ts');
      if (
        !bcTypes.includes('export function mapSlowMoReplayProgress(') ||
        !bcTypes.includes('export function getHighlightVisualState(') ||
        !bcTypes.includes('SLOW-MO · 0.25×')
      ) {
        return 'matchBroadcastTypes.ts missing mapSlowMoReplayProgress, getHighlightVisualState, or SLOW-MO · 0.25× state';
      }

      const bcSeq = read('src/shared/cinematics/useMatchBroadcastSequence.ts');
      for (const token of [
        'const ARENA_READY_END = 4250;',
        'const ARENA_UNLOCK_AT = 5250;',
        'const FAST_ROUND_READY_END = 2900;',
        'const FAST_ROUND_UNLOCK_AT = 3900;',
        'const DEFAULT_END_HIGHLIGHT_MS = 8000;',
        'highlightLinearProgress: number;',
        'mapSlowMoReplayProgress(',
      ]) {
        if (!bcSeq.includes(token)) {
          return `useMatchBroadcastSequence.ts missing paced intro / 8s slow-mo token: ${token}`;
        }
      }

      const bcOverlay = read('src/shared/cinematics/MatchBroadcastOverlay.tsx');
      if (
        !bcOverlay.includes('getHighlightVisualState(') ||
        !bcOverlay.includes('highlightLinearProgress?: number;') ||
        !bcOverlay.includes('data-slowmo-badge="true"') ||
        !bcOverlay.includes('data-replay-fadeout="true"')
      ) {
        return 'MatchBroadcastOverlay.tsx missing slow-mo badge, fade-out curtain, or highlightLinearProgress wiring';
      }
      if (forbiddenTokens.test(bcOverlay)) {
        return 'MatchBroadcastOverlay.tsx contains forbidden backdrop-blur or violet/purple/indigo/fuchsia class';
      }

      const soccerPhys = read('src/soccer-arena/physics.ts');
      if (!soccerPhys.includes('const COUNTDOWN_SECONDS = 5.25;')) {
        return 'physics.ts COUNTDOWN_SECONDS must be synced to 5.25s';
      }
      const sumoPhys = read('src/sumo-arena/sumoPhysics.ts');
      if (!sumoPhys.includes('state.revealTimer = state.roundNumber > 1 ? 3.90 : 5.25;')) {
        return 'sumoPhysics.ts revealTimer must be synced to 3.90s (R2+) / 5.25s (R1)';
      }

      // 2. RobotHeroPreview3D, 5.0s 4-stage VersusFaceOffOverlay, and 3-tier ChampionPodiumOverlay
      const hero3d = read('src/shared/cinematics/RobotHeroPreview3D.tsx');
      if (!hero3d.includes('loadCachedGlbScene') || hero3d.includes('new DRACOLoader(')) {
        return 'RobotHeroPreview3D.tsx must reuse loadCachedGlbScene and never instantiate new DRACOLoader()';
      }
      if (forbiddenTokens.test(hero3d)) {
        return 'RobotHeroPreview3D.tsx contains forbidden backdrop-blur or violet/purple/indigo/fuchsia class';
      }

      const vsOverlay = read('src/shared/cinematics/VersusFaceOffOverlay.tsx');
      for (const token of [
        'export function getVersusStageForElapsed(',
        "'vs-drop'",
        "'vs-impact'",
        "'split-slam'",
        "'faceoff-hold'",
        "'fade-out'",
        'data-vs-stage={stage}',
        '<RobotHeroPreview3D',
        'facing="right"',
        'facing="left"',
      ]) {
        if (!vsOverlay.includes(token)) {
          return `VersusFaceOffOverlay.tsx missing required 5.0s storyboard token: ${token}`;
        }
      }
      if (forbiddenTokens.test(vsOverlay)) {
        return 'VersusFaceOffOverlay.tsx contains forbidden backdrop-blur or violet/purple/indigo/fuchsia class';
      }

      const podiumOverlay = read('src/shared/cinematics/ChampionPodiumOverlay.tsx');
      for (const token of [
        'data-podium-rank="1"',
        'data-podium-rank="2"',
        'data-podium-rank="3"',
        'CHAMPION · GOLD MEDALIST',
        '2ND · SILVER',
        '3RD · BRONZE',
        '<RobotHeroPreview3D',
        'facing="front"',
      ]) {
        if (!podiumOverlay.includes(token)) {
          return `ChampionPodiumOverlay.tsx missing required 3-tier Olympic podium token: ${token}`;
        }
      }
      if (forbiddenTokens.test(podiumOverlay)) {
        return 'ChampionPodiumOverlay.tsx contains forbidden backdrop-blur or violet/purple/indigo/fuchsia class';
      }

      // 3. Fixed modal height on zoom + 6.8s expressive elimination bracket transition + onViewPodium + no overlapping floating leaderboard
      const outcomeModal = read('src/soccer-arena/tournament/TournamentOutcomeBracketModal.tsx');
      for (const token of [
        'h-[86dvh] max-h-[86dvh] sm:h-[88dvh] sm:max-h-[88dvh]',
        'export const BEAT1_LOCK_END_MS = 700;',
        'export const BEAT1_ELIM_END_MS = 2500;',
        'export const BEAT1_END_MS = 3600;',
        'export const BEAT2_END_MS = 6000;',
        'export const BEAT3_FIRE_MS = 6750;',
        'export const BEAT3_TOTAL_MS = 6800;',
        'export function getOutcomeBracketTimelineState(',
        'resultAnimStage={elimStage}',
        'onViewPodium?: () => void;',
      ]) {
        if (!outcomeModal.includes(token)) {
          return `TournamentOutcomeBracketModal.tsx missing fixed-height / 6.8s elimination pacing / podium token: ${token}`;
        }
      }

      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      if (portal.includes('OVERALL TOURNAMENT LEADERBOARD')) {
        return 'TournamentTeamPortal.tsx regressed: overlapping floating OVERALL TOURNAMENT LEADERBOARD card must remain removed';
      }
      if (portal.includes('nextMatchId === null')) {
        return 'TournamentTeamPortal.tsx must use strict isGrandFinalMatch(m) instead of raw nextMatchId === null (prevents 3rd-place false champion)';
      }
      for (const token of [
        'isGrandFinalMatch',
        'completedOutcomeMatchIdsRef',
        'hasPendingPredecessorOutcome',
        'reconcileTournamentBracketFromSpectator',
        'endSequenceFallbackTimerRef',
        'transferConnectedLocalPhonesTo',
        'isTournamentEffectivelyStarted',
        '<VersusFaceOffOverlay',
        '<ChampionPodiumOverlay',
        'highlightDurationMs: 8000',
        'highlightLinearProgress={broadcast.highlightLinearProgress}',
        'sumoMatch.roundNumber > 1 ? 3.90 : 5.25',
        'h-[88dvh] max-h-[88dvh]',
        'onViewPodium={',
      ]) {
        if (!portal.includes(token)) {
          return `TournamentTeamPortal.tsx missing VS/Podium/8s-replay/Walkover/fixed-height token: ${token}`;
        }
      }

      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      for (const token of [
        '<VersusFaceOffOverlay',
        'h-[90dvh] max-h-[90dvh]',
        'tryRecoverFinishedRoomFromBracket',
        'outcomeModalRef',
        'syncControllerUrlRoomCode',
        'recoverFromAuthoritativeTournamentState',
      ]) {
        if (!phone.includes(token)) {
          return `PhoneControllerPage.tsx missing VS / Walkover bracket recovery / fixed h-[90dvh] token: ${token}`;
        }
      }

      // 4. Strict Grand Final check (zero 3rd-place false champion) + Gold/Red borders + finished-room keep-alive + 16.5s spectator transfer
      const engine = read('src/soccer-arena/tournament/tournamentEngine.ts');
      if (
        !engine.includes('export function isGrandFinalMatch(') ||
        !engine.includes('isGrandFinalMatch(m)')
      ) {
        return 'tournamentEngine.ts must export and use strict isGrandFinalMatch(m) so consolation matches never crown a false champion';
      }

      const bracket = read('src/soccer-arena/tournament/ManagementStyleBracket.tsx');
      for (const token of [
        'isGfFinished',
        '1ST · WIN',
        '2ND · LOSE',
        'border-amber-400/90',
        'border-rose-500/85',
        '@keyframes msbElimSlash',
        '@keyframes msbElimCrimsonFlash',
        '@keyframes msbElimLoserDim',
        'data-elim-slash="true"',
        "'ELIMINATED'",
        "'ADVANCES'",
      ]) {
        if (!bracket.includes(token)) {
          return `ManagementStyleBracket.tsx missing Grand Final Gold/Red or expressive elimination token: ${token}`;
        }
      }

      const hub = read('src/soccer-arena/tournament/TournamentHubPage.tsx');
      if (hub.includes('nextMatchId === null')) {
        return 'TournamentHubPage.tsx must delegate Grand Final checks to isGrandFinalMatch(m) (0 raw nextMatchId === null)';
      }
      for (const token of [
        'function isGrandFinalBracketMatch(',
        'return isGrandFinalMatch(m);',
        'function reconcileBracketFinishedMatches(',
        'isGrandFinalFinishedCard',
        '1ST · WIN',
        '2ND · LOSE',
        'SPECTATOR_AUTO_TRANSFER_FALLBACK_MS = 18500',
        'FINISHED_ROOM_HOST_KEEPALIVE_MS = 35000',
        'pendingSlotTransfers',
        'scheduleOrderedSideTransfers',
        'pendingTeamTransfers',
        'h-[68dvh] max-h-[68dvh]',
      ]) {
        if (!hub.includes(token)) {
          return `TournamentHubPage.tsx missing Grand Final reconciliation / keep-alive / Gold-Red border / 18500ms transfer / fixed zoom token: ${token}`;
        }
      }

      // 5. SpectatorPage full player-grade broadcast, slow-mo replay, VS face-off, Podium & Walkover auto-follow winner
      const spectator = read('src/soccer-arena/tournament/SpectatorPage.tsx');
      for (const token of [
        'ReplayRingBuffer',
        'sampleReplayFramePair',
        'lerpAngle',
        'useMatchBroadcastSequence',
        '<MatchBroadcastOverlay',
        '<VersusFaceOffOverlay',
        '<ChampionPodiumOverlay',
        '<TournamentOutcomeBracketModal',
        'highlightDurationMs: 8000',
        'highlightLinearProgress={broadcast.highlightLinearProgress}',
        'setCinematicOverride',
        'Following Winner:',
        'Back to Bracket',
        'pendingTransferRef',
        'mergedBracketNodes',
        'isStrictGrandFinalMatch',
        'extractStrictChampionName',
        'watchedMatchIdRef',
        'isWatchedMatchFinishedOrTransitioning',
        'h-[86dvh] max-h-[86dvh]',
      ]) {
        if (!spectator.includes(token)) {
          return `SpectatorPage.tsx missing full broadcast / Walkover auto-follow / strict GF / fixed-height token: ${token}`;
        }
      }

      // 6. Pre-match ColorWheelPicker & 8s slow-mo replay inside BOTH Soccer & Sumo Practice Ready modals
      const soccer = read('src/soccer-arena/SoccerBotArena.tsx');
      for (const token of [
        'readyColorWheelOpen',
        '<ColorWheelPicker',
        'highlightDurationMs: 8000',
        'highlightLinearProgress={broadcastHighlightLinearProgress}',
      ]) {
        if (!soccer.includes(token)) {
          return `SoccerBotArena.tsx missing Practice Ready ColorWheelPicker or 8s slow-mo replay token: ${token}`;
        }
      }

      const sumo = read('src/sumo-arena/SumoBotGame.tsx');
      for (const token of [
        'readyColorWheelOpen',
        '<ColorWheelPicker',
        'highlightDurationMs: 8000',
        'highlightLinearProgress={broadcast.highlightLinearProgress}',
      ]) {
        if (!sumo.includes(token)) {
          return `SumoBotGame.tsx missing Practice Ready ColorWheelPicker or 8s slow-mo replay token: ${token}`;
        }
      }

      return null;
    },
  },
  {
    name: 'Soccer Live Host failover anti-regression, QR team/robot preservation, HD telephoto/flip + 3D woven-net physics, and 6.8s expressive elimination bracket',
    run() {
      const link = read('src/soccer-arena/wirelessLink.ts');
      for (const token of [
        'checkManagementHubHostOnline',
        'evaluateAuthoritativeRecovery',
        'isPlaceholderTeamLabel',
        'parseControllerQrUrl',
        'resolveFailoverTeamAndVisibility',
      ]) {
        if (!link.includes(token)) {
          return `wirelessLink.ts missing failover/QR preservation export: ${token}`;
        }
      }

      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      for (const token of [
        'FAILOVER_RETIRING_HOST_KEEPALIVE_MS',
        'retiringFailoverHostsRef',
        'resolveFailoverTeamAndVisibility',
      ]) {
        if (!portal.includes(token)) {
          return `TournamentTeamPortal.tsx missing retiring-host keepalive / visibility guard: ${token}`;
        }
      }

      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      for (const token of [
        'parseControllerQrUrl',
        'evaluateAuthoritativeRecovery',
        'finishedMatchIdsRef',
        'deadRoomCodesRef',
      ]) {
        if (!phone.includes(token)) {
          return `PhoneControllerPage.tsx missing QR parser / anti-regression recovery guard: ${token}`;
        }
      }

      const scene = read('src/soccer-arena/scene.ts');
      for (const token of ['OVERHEAD_CAM_FOV', 'computeTargetDpr', 'updateNetPhysics']) {
        if (!scene.includes(token)) {
          return `scene.ts missing HD DPR / telephoto camera / 3D woven-net ripple token: ${token}`;
        }
      }

      const physics = read('src/soccer-arena/physics.ts');
      if (!physics.includes('stepBallInGoalNet')) {
        return 'physics.ts missing stepBallInGoalNet ball-in-net goaling physics';
      }

      const modal = read('src/soccer-arena/tournament/TournamentOutcomeBracketModal.tsx');
      for (const token of [
        'BEAT1_END_MS = 3600',
        'BEAT2_END_MS = 6000',
        'BEAT3_TOTAL_MS = 6800',
      ]) {
        if (!modal.includes(token)) {
          return `TournamentOutcomeBracketModal.tsx missing 6.8s elimination timeline constant: ${token}`;
        }
      }

      const bracket = read('src/soccer-arena/tournament/ManagementStyleBracket.tsx');
      if (!bracket.includes('msbElimSlash')) {
        return 'ManagementStyleBracket.tsx missing msbElimSlash red strikethrough slash animation';
      }

      return null;
    },
  },
  {
    name: 'Mandatory Tournament Controller-Disconnect QR Reconnect Modal enabled across Soccer, E-Sumo, and Ero-MazeBot',
    run() {
      const portal = read('src/soccer-arena/tournament/TournamentTeamPortal.tsx');
      for (const token of [
        'controllerReconnectQrOpen',
        'shouldRequireControllerReconnectQr',
        'Connect Controller to Continue',
        'Phone Controller Reconnect QR',
      ]) {
        if (!portal.includes(token)) {
          return `TournamentTeamPortal.tsx missing mandatory disconnect QR modal token: ${token}`;
        }
      }

      const maze = read('src/maze-arena/MazeBotGame.tsx');
      for (const token of [
        'mazeControllerReconnectQrOpen',
        'shouldRequireMazeControllerReconnectQr',
        'Connect Controller to Continue',
        'Phone Controller Reconnect QR',
      ]) {
        if (!maze.includes(token)) {
          return `MazeBotGame.tsx missing mandatory disconnect QR modal token: ${token}`;
        }
      }

      return null;
    },
  },
  {
    name: 'VS/Podium real custom robot color priority, cross-phone haptics, smart screen-muted-only phone audio routing, and cinematic VS/READY/FIGHT drop background beds',
    run() {
      const hero = read('src/shared/cinematics/RobotHeroPreview3D.tsx');
      if (!hero.includes('latestHexRef')) {
        return 'RobotHeroPreview3D.tsx missing latestHexRef async GLB color sync';
      }

      const sound = read('src/soccer-arena/soundFx.ts');
      for (const token of [
        'setRuntimeSoundMutedOverride',
        'getDeviceHapticSupport',
        'triggerIosTapticTick',
        'vs_drop',
        'vs_slam',
      ]) {
        if (!sound.includes(token)) {
          return `soundFx.ts missing runtime mute override or cross-phone haptics token: ${token}`;
        }
      }

      const announcer = read('src/shared/cinematics/robotAnnouncer.ts');
      for (const token of [
        'vs_drop_bed',
        'vs_impact_drop',
        'vs_split_slam',
        'stopCinematicBackgroundBed',
        'startCinematicTensionBed',
      ]) {
        if (!announcer.includes(token)) {
          return `robotAnnouncer.ts missing cinematic drop/tension background sound token: ${token}`;
        }
      }

      const link = read('src/soccer-arena/wirelessLink.ts');
      for (const token of ["'screen_audio'", 'screenMuted', 'screenMutedBySide']) {
        if (!link.includes(token)) {
          return `wirelessLink.ts missing screen-mute routing token: ${token}`;
        }
      }

      const phone = read('src/soccer-arena/PhoneControllerPage.tsx');
      for (const token of [
        'setRuntimeSoundMutedOverride',
        'hostScreenMuted',
        'effectivePhoneMuted',
        "fireHaptic('boost')",
        "fireHaptic('vs_drop')",
      ]) {
        if (!phone.includes(token)) {
          return `PhoneControllerPage.tsx missing smart screen-muted phone audio or haptic token: ${token}`;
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
