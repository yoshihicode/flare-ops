import { useCallback, useEffect, useRef, useState } from 'react';
import { WireframeFpsEngine } from './game/engine';
import { GameMode, GameSettings, HudState, MapId, PrimaryWeaponId } from './game/types';
import { TacticalHud } from './components/TacticalHud';
import { BriefingOverlay } from './components/BriefingOverlay';
import { MultiplayerPanel } from './components/MultiplayerPanel';
import { NetSession, type SessionView } from './net/session';
import type { NetMapId } from './net/protocol';
import { LANG, switchLang, takeLangCarry, tx, type Lang } from './i18n';

/** Menu selections kept across the reload when the language is switched. */
interface LangCarry {
  mode: GameMode;
  map: MapId;
  weapon: PrimaryWeaponId;
  settings: GameSettings;
}
const LANG_CARRY = takeLangCarry<LangCarry>();

const INITIAL_HUD: HudState = {
  phase: 'menu',
  mode: 'annihilation',
  mapId: 'valley',
  primaryWeaponId: 'carbine',
  primaryShortName: 'VX-416',
  nextPrimaryWeaponId: 'carbine',
  loadoutChangeable: false,
  countdownSec: 0,
  goBannerTimer: 0,
  respawnTimerSec: 0,
  hp: 100,
  maxHp: 100,
  stamina: 100,
  bleeding: false,
  armor: 100,
  armorMax: 100,
  wounds: { arm: 0, leg: 0 },
  bandaging: false,
  bandageProgress: 0,
  lootProgress: null,
  lootLabel: null,
  bandages: 3,
  fragGrenades: 2,
  smokeGrenades: 2,
  stance: 'stand',
  lean: 0,
  sprinting: false,
  stabilityLabel: tx('立位腰だめ (ブレ大 · 右クリックで精密照準)', 'Standing, hip fire (wide spread · right click to aim)'),
  weapon: {
    id: 'carbine',
    name: tx('VX-416 カービン', 'VX-416 Carbine'),
    mag: 30,
    magSize: 30,
    reserve: 150,
    spareMags: 5,
    maxMags: 5,
    reloadDiscard: 0,
    fireMode: 'auto',
    reloading: false,
    reloadProgress: 0,
    ads: false,
    scopeZoom: null,
  },
  crosshairSpread: 16,
  hitMarker: 'none',
  damageFlash: 0,
  damageDirectionDeg: null,
  playerX: 0,
  playerY: 0,
  playerZ: 0,
  playerYawRad: 0,
  kills: 0,
  deaths: 0,
  elapsedSec: 0,
  elimination: {
    round: 1,
    roundsToWin: 3,
    maxRounds: 7,
    allyScore: 0,
    enemyScore: 0,
    teamSize: 6,
    aliveAllies: 6,
    aliveEnemies: 6,
    roundTimeLeftSec: 180,
    roundBanner: null,
    radarActive: false,
    spectating: null,
    fastForward: false,
    history: [],
  },
  playArea: null,
  ctf: {
    allyScore: 0,
    enemyScore: 0,
    targetScore: 3,
    carryingEnemyFlag: false,
    flags: [],
    timeLeftSec: null,
    spawnProtectSec: 0,
    zoneWarning: false,
  },
  domination: { allyScore: 0, enemyScore: 0, targetScore: 250, zones: [] },
  extraction: {
    intelCollected: 0,
    intelTotal: 3,
    extractActive: false,
    extractProgressSec: 0,
    extractRequiredSec: 15,
    inExtractZone: false,
  },
  defense: {
    wave: 1,
    totalWaves: 4,
    coreHp: 600,
    coreMaxHp: 600,
    remainingEnemies: 7,
    totalWaveEnemies: 7,
    aliveAllies: 2,
    totalAllies: 2,
    coreUnderAttack: false,
  },
  foxhunt: {
    escapedSec: 0,
    requiredSec: 5,
    inExtractZone: false,
    extractDistance: 120,
    aliveHunters: 11,
    radarScanInSec: 18,
    huntedAlert: false,
  },
  tdm: {
    allyScore: 0,
    enemyScore: 0,
    targetScore: 40,
    aliveAllies: 5,
    aliveEnemies: 6,
  },
  ffa: {
    playerKills: 0,
    targetScore: 25,
    leaderKills: 0,
    playerRank: 1,
    totalCombatants: 10,
  },
  interactPrompt: null,
  markers: [],
  objectives: [],
  killFeed: [],
  pointerLocked: false,
  qualityHint: null,
  qualityHintFps: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WireframeFpsEngine | null>(null);

  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [selectedMode, setSelectedMode] = useState<GameMode>(LANG_CARRY?.mode ?? 'annihilation');
  const [selectedMap, setSelectedMap] = useState<MapId>(LANG_CARRY?.map ?? 'valley');
  const [selectedWeapon, setSelectedWeapon] = useState<PrimaryWeaponId>(LANG_CARRY?.weapon ?? 'carbine');
  const [settings, setSettings] = useState<GameSettings>(LANG_CARRY?.settings ?? {
    sensitivity: 1.0,
    quality: 'medium',
    ctfTimeLimitMin: 15,
    volume: 0.65,
    showHud: true,
    showEnemiesOnMap: true,
    friendlyFire: false,
    supplyCrates: true,
  });
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;
  const weaponRef = useRef<PrimaryWeaponId>(selectedWeapon);
  weaponRef.current = selectedWeapon;

  // ---- multiplayer
  const [playMode, setPlayMode] = useState<'single' | 'multi'>('single');
  const sessionRef = useRef<NetSession | null>(null);
  if (!sessionRef.current) sessionRef.current = new NetSession();
  const session = sessionRef.current;
  const [netView, setNetView] = useState<SessionView>(session.view);
  useEffect(() => session.subscribe(setNetView), [session]);
  // A primary picked during a match (while down, or in the pause menu) becomes the briefing's choice too,
  // so a restart or the next match starts with it.
  const inMatch = hud.phase === 'playing' || hud.phase === 'paused';
  useEffect(() => {
    if (inMatch) setSelectedWeapon(hud.nextPrimaryWeaponId);
  }, [inMatch, hud.nextPrimaryWeaponId]);
  // reload / closed tab: say goodbye right away so the room does not linger in the list
  useEffect(() => {
    const bye = () => session.close();
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, [session]);
  useEffect(() => {
    session.onStart = (m) => {
      engineRef.current?.updateSettings(settingsRef.current);
      engineRef.current?.startNetMatch(session, m, weaponRef.current);
    };
    return () => {
      session.onStart = null;
    };
  }, [session]);
  const inRoom = netView.phase === 'room' || netView.phase === 'playing';

  // ---- in-game chat: Enter opens a box, Enter sends, Esc closes; recent lines fade after 10 s
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [, setChatTick] = useState(0);
  const onlinePlaying = netView.phase === 'playing' && hud.phase === 'playing';
  useEffect(() => {
    if (!onlinePlaying) {
      setChatOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      engineRef.current?.releaseInput();
      setChatOpen(true);
    };
    window.addEventListener('keydown', onKey);
    const tick = setInterval(() => setChatTick((x) => x + 1), 1000);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearInterval(tick);
    };
  }, [onlinePlaying]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new WireframeFpsEngine(mount, (nextHud) => {
      setHud(nextHud);
    });
    engineRef.current = engine;
    if (LANG_CARRY) {
      engine.updateSettings(settingsRef.current);
      engine.previewMap(LANG_CARRY.map);
    }
    // Dev-only handle for automated play-tests (stripped from production builds).
    if (import.meta.env.DEV) (window as unknown as { __flareEngine?: WireframeFpsEngine }).__flareEngine = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      settingsRef.current = next;
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleSelectMap = useCallback((mapId: MapId) => {
    setSelectedMap(mapId);
    engineRef.current?.previewMap(mapId);
  }, []);

  const handleDeploy = useCallback((mode: GameMode, mapId: MapId, weaponId: PrimaryWeaponId) => {
    engineRef.current?.updateSettings(settingsRef.current);
    engineRef.current?.startGame(mode, mapId, weaponId);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    engineRef.current?.returnToMenu();
  }, []);

  const handlePreviewNetMap = useCallback((id: NetMapId) => {
    setSelectedMap(id);
    engineRef.current?.previewMap(id);
  }, []);

  const online =
    playMode === 'multi' && (inRoom || engineRef.current?.isOnline)
      ? {
          host: session.isHost,
          onBackToRoom: () => {
            if (session.isHost && netView.status === 'playing') session.end();
            engineRef.current?.endNetMatch();
          },
          onLeave: () => {
            engineRef.current?.endNetMatch();
            session.close();
          },
        }
      : null;

  const showMultiLobby = playMode === 'multi' && hud.phase === 'menu';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#05080d]">
      <div ref={canvasMountRef} className="w-full h-full" />

      {hud.phase === 'playing' && (
        <TacticalHud
          hud={hud}
          showHud={settings.showHud}
        />
      )}

      {onlinePlaying && (
        <div className="fixed left-4 bottom-[236px] z-40 w-80 pointer-events-none">
          <div className="space-y-0.5 mb-1">
            {netView.chat
              .filter((c) => chatOpen || Date.now() - c.at < 10000)
              .slice(chatOpen ? -10 : -5)
              .map((c, i) => (
                <div key={i} className="text-xs bg-[#04070d]/70 rounded px-2 py-0.5 break-words">
                  <span className={c.mine ? 'text-sky-300' : 'text-amber-200'}>{c.name}</span>
                  <span className="text-slate-500">：</span>
                  <span className="text-slate-100">{c.text}</span>
                </div>
              ))}
          </div>
          {chatOpen ? (
            <form
              className="pointer-events-auto"
              onSubmit={(e) => {
                e.preventDefault();
                session.chat(chatText);
                setChatText('');
                setChatOpen(false);
              }}
            >
              <input
                autoFocus
                maxLength={120}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setChatText('');
                    setChatOpen(false);
                  }
                }}
                onBlur={() => setChatOpen(false)}
                placeholder={tx('チャット（Enterで送信・Escで閉じる）', 'Chat (Enter to send, Esc to close)')}
                className="w-full bg-[#060b14]/95 border border-sky-500/60 rounded px-2 py-1.5 text-sm text-slate-100 focus:outline-none"
              />
            </form>
          ) : (
            <div className="text-[10px] text-slate-500">{tx('Enter：チャット', 'Enter: chat')}</div>
          )}
        </div>
      )}

      {hud.phase === 'menu' && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 flex gap-1 bg-[#060b14]/95 p-1 rounded-md border border-slate-700">
          {(['single', 'multi'] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={m === 'single' && inRoom}
              onClick={() => setPlayMode(m)}
              className={`px-4 py-1.5 text-xs rounded font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                playMode === m ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {m === 'single' ? tx('シングルプレイ', 'Single player') : tx('マルチプレイ', 'Multiplayer')}
            </button>
          ))}
        </div>
      )}

      {hud.phase === 'menu' && !inRoom && (
        <div
          className="fixed top-3 right-3 z-40 flex gap-1 bg-[#060b14]/95 p-1 rounded-md border border-slate-700"
          role="group"
          aria-label={tx('表示言語', 'Language')}
        >
          {(['ja', 'en'] as const satisfies readonly Lang[]).map((l) => (
            <button
              key={l}
              type="button"
              lang={l}
              aria-pressed={LANG === l}
              onClick={() =>
                switchLang(l, { mode: selectedMode, map: selectedMap, weapon: selectedWeapon, settings: settingsRef.current } satisfies LangCarry)
              }
              className={`px-3 py-1.5 text-xs rounded font-semibold cursor-pointer transition-colors ${
                LANG === l ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {l === 'ja' ? '日本語' : 'EN'}
            </button>
          ))}
        </div>
      )}

      {showMultiLobby && (
        <div className="fixed inset-0 z-30 overflow-y-auto bg-gradient-to-r from-[#04070d]/92 via-[#04070d]/80 to-[#04070d]/40 p-5 pt-16 lg:p-8 lg:pt-16">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl font-bold text-slate-100 mb-3">FLARE OPS <span className="text-sky-300 text-lg">{tx('マルチプレイ', 'Multiplayer')}</span></h1>
            <MultiplayerPanel
              session={session}
              view={netView}
              selectedWeapon={selectedWeapon}
              onSelectWeapon={setSelectedWeapon}
              onPreviewMap={handlePreviewNetMap}
            />
          </div>
        </div>
      )}

      {hud.phase !== 'playing' && !showMultiLobby && (
        <BriefingOverlay
          hud={hud}
          selectedMode={selectedMode}
          selectedMap={selectedMap}
          selectedWeapon={selectedWeapon}
          settings={settings}
          onSelectMode={setSelectedMode}
          onSelectMap={handleSelectMap}
          onSelectWeapon={setSelectedWeapon}
          onSelectNextPrimary={(id) => engineRef.current?.setNextPrimary(id)}
          onUpdateSettings={handleUpdateSettings}
          onDeploy={handleDeploy}
          onResume={handleResume}
          onReturnToMenu={handleReturnToMenu}
          online={online}
          onAnswerQualityHint={(accept) => {
            const hint = hud.qualityHint;
            if (accept && hint) handleUpdateSettings({ quality: hint });
            engineRef.current?.answerQualityHint(accept);
          }}
        />
      )}
    </div>
  );
}
