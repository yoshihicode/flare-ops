import React from 'react';
import { Crosshair, Flag, Shield, Compass, ShieldAlert, Footprints, Swords, Skull, Play, RotateCcw, Map as MapIcon } from 'lucide-react';
import {
  GameMode,
  GameSettings,
  GRAPHICS_QUALITIES,
  GRAPHICS_QUALITY_LABEL,
  GraphicsQuality,
  HudState,
  MAP_CATALOG,
  MapId,
  PRIMARY_WEAPON_CATALOG,
  PrimaryWeaponId,
} from '../game/types';
import { ELIMINATION_WALKABLE_AREA, computeTeamSize } from '../game/elimination';
import { GAME_TUNING } from '../game/tuning';
import { tx } from '../i18n';

interface BriefingOverlayProps {
  hud: HudState;
  selectedMode: GameMode;
  selectedMap: MapId;
  selectedWeapon: PrimaryWeaponId;
  settings: GameSettings;
  onSelectMode: (mode: GameMode) => void;
  onSelectMap: (mapId: MapId) => void;
  onSelectWeapon: (weaponId: PrimaryWeaponId) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onDeploy: (mode: GameMode, mapId: MapId, weaponId: PrimaryWeaponId) => void;
  onResume: () => void;
  onReturnToMenu: () => void;
  /** Set during / after an online match: changes the pause and result buttons. */
  online?: { host: boolean; onBackToRoom: () => void; onLeave: () => void } | null;
  /** Answer to the "frame rate is low — lower the quality?" suggestion. */
  onAnswerQualityHint: (accept: boolean) => void;
  /** Pick the primary for the next deploy (respawn / next elimination round), from the pause menu. */
  onSelectNextPrimary: (weaponId: PrimaryWeaponId) => void;
}

const QUALITY_HELP: Record<GraphicsQuality, string> = {
  high: tx('720ライン・フルカラー・影あり', '720 lines, full color, shadows'),
  medium: tx('480ライン・16bitカラー（ディザ）・影は軽め', '480 lines, 16-bit color (dithered), light shadows'),
  low: tx('480ライン・16bitカラー（ディザ）・影なし・演出を軽く（低スペックPC向け）', '480 lines, 16-bit color (dithered), no shadows, lighter effects (for low-end PCs)'),
};

const MODES: Array<{
  id: GameMode;
  title: string;
  subtitle: string;
  summary: string;
  winCondition: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'annihilation',
    title: tx('殲滅戦（ラウンド制）', 'Elimination (rounds)'),
    subtitle: tx(
      `Elimination · ${GAME_TUNING.elimination.roundsToWin}本先取 · リスポーンなし`,
      `Elimination · first to ${GAME_TUNING.elimination.roundsToWin} · no respawns`,
    ),
    summary:
      tx('マップの広さに応じた人数のチーム戦。倒れたらそのラウンドは復帰できず、生き残っている味方の視点で観戦する。相手チームを全滅させればラウンド勝利、同時全滅は引き分け。', 'Team battle with team size set by the map. If you go down you are out for the round and spectate a surviving teammate. Wipe out the other team to win the round; a mutual wipe is a draw.'),
    winCondition: tx(
      `先に${GAME_TUNING.elimination.roundsToWin}ラウンド取得（最大${GAME_TUNING.elimination.maxRounds}ラウンド）`,
      `First to ${GAME_TUNING.elimination.roundsToWin} rounds (max ${GAME_TUNING.elimination.maxRounds})`,
    ),
    icon: Crosshair,
  },
  {
    id: 'ctf',
    title: tx('キャプチャーザフラッグ', 'Capture the Flag'),
    subtitle: tx('Capture the Flag · 各陣地に旗3本', 'Capture the Flag · 3 flags per side'),
    summary:
      tx('敵陣に散らばる旗（狭いマップは2本）をしゃがんで2秒で確保し、自陣ゴールへ持ち帰る。運搬中は少し遅い。倒されると旗はその場に落ちる。持ち帰った旗は消滅。復活は20秒後に自陣、敵の出現地点には入れない。', 'Crouch on an enemy flag (2 on small maps) for 2 s to grab it and bring it to your goal. You move a little slower while carrying. If you go down, the flag drops where you fell. Delivered flags are removed. You respawn at your base after 20 s and cannot enter the enemy spawn.'),
    winCondition: tx('敵の旗をすべて持ち帰る（時間切れは点数、同点は引き分け）', 'Bring home every enemy flag (on time-out, most points wins; a tie is a draw)'),
    icon: Flag,
  },
  {
    id: 'domination',
    title: tx('拠点制圧', 'Domination'),
    subtitle: 'Sector Control · 250 Pts',
    summary: tx('マップ内の3拠点(A・B・C)を確保し、支配スコアを蓄積する。', 'Hold the three zones (A, B, C) to build up a control score.'),
    winCondition: tx('支配スコア250到達', 'Reach 250 control points'),
    icon: Shield,
  },
  {
    id: 'extraction',
    title: tx('脱出', 'Extraction'),
    subtitle: 'Extraction Survival',
    summary: tx('機密データコア3基を回収後、指定された脱出地点で追撃を凌ぎ生還する。', 'Collect three intel cores, then hold out at the extraction point until you get away.'),
    winCondition: tx('データ3基回収後に15秒耐久して脱出', 'Collect 3 cores, then survive 15 s to extract'),
    icon: Compass,
  },
  {
    id: 'defense',
    title: tx('拠点防御', 'Base Defense'),
    subtitle: 'Base Defense · 4 Waves',
    summary: tx('味方小隊2名と共に司令コア周辺へ防衛線を敷き、押し寄せる4ウェーブの敵部隊からコアを守り抜く。', 'Hold a line around the command core with two squadmates and protect it from four waves of attackers.'),
    winCondition: tx('防衛コアを死守し全4ウェーブを撃退', 'Keep the core alive through all 4 waves'),
    icon: ShieldAlert,
  },
  {
    id: 'foxhunt',
    title: tx('キツネ狩り', 'Fox Hunt'),
    subtitle: 'Solo Foxhunt Escape',
    summary: tx('味方ゼロの単独状態で敵陣最奥からスタート。定期レーダー掃射と追跡部隊を振り切り脱出地点へ逃げ切れ。', 'Start alone deep inside enemy ground. Shake off radar sweeps and hunting squads and reach the exit.'),
    winCondition: tx('一人で敵陣を突破し脱出ゲートを5秒確保', 'Break out alone and hold the exit gate for 5 s'),
    icon: Footprints,
  },
  {
    id: 'tdm',
    title: tx('チームデスマッチ', 'Team Deathmatch'),
    subtitle: 'Team Deathmatch · 40 Kills',
    summary: tx('6対6の部隊戦で撃破数を競う総力戦。倒れても味方拠点へ即時復帰し、先に40キルを達成した陣営が勝利する。', '6 vs 6, most kills wins. You respawn at your base right away; the first team to 40 kills wins.'),
    winCondition: tx('味方陣営で先に40撃破を達成', 'Your team reaches 40 kills first'),
    icon: Swords,
  },
  {
    id: 'ffa',
    title: tx('フリーフォーオール', 'Free-for-all'),
    subtitle: 'Free-For-All · 25 Kills',
    summary: tx('味方なしの10名全員が敵同士のサバイバル乱戦。互いに撃ち合うAI競合者を出し抜き、誰よりも早く25キルに到達せよ。', 'Ten fighters, no allies, everyone against everyone. Outplay the AI rivals and be first to 25 kills.'),
    winCondition: tx('単独で誰よりも早く25撃破を達成', 'Be the first to 25 kills'),
    icon: Skull,
  },
];

export const BriefingOverlay: React.FC<BriefingOverlayProps> = React.memo(({
  hud,
  selectedMode,
  selectedMap,
  selectedWeapon,
  settings,
  onSelectMode,
  onSelectMap,
  onSelectWeapon,
  onUpdateSettings,
  onDeploy,
  onResume,
  onReturnToMenu,
  online,
  onAnswerQualityHint,
  onSelectNextPrimary,
}) => {
  if (hud.phase === 'playing') return null;

  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#04070d]/82">
        <div className="bg-[#070d17] border border-sky-400/30 rounded-lg p-7 w-full max-w-md">
          <h2 className="font-display text-2xl font-bold text-slate-100 mb-1">{tx('作戦一時停止', 'Paused')}</h2>
          <p className="text-xs text-slate-400 mb-6">{tx('設定を調整するか、戦闘を再開してください。', 'Adjust the settings or resume the fight.')}</p>

          <div className="space-y-4 mb-6">
            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                <span>{tx('マウス感度', 'Mouse sensitivity')}</span>
                <span className="font-mono-tabular text-sky-300">{settings.sensitivity.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min="0.3"
                max="2.5"
                step="0.1"
                value={settings.sensitivity}
                onChange={(e) => onUpdateSettings({ sensitivity: parseFloat(e.target.value) })}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                <span>{tx('効果音ボリューム', 'Sound volume')}</span>
                <span className="font-mono-tabular text-sky-300">{Math.round(settings.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.volume}
                onChange={(e) => onUpdateSettings({ volume: parseFloat(e.target.value) })}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            {hud.qualityHint && (
              <div className="rounded border border-amber-500/50 bg-amber-500/10 p-2.5 text-xs text-amber-100">
                <div className="mb-2">
                  {tx(
                    `動作が重いようです（平均 ${hud.qualityHintFps} fps）。描画品質を「${GRAPHICS_QUALITY_LABEL[hud.qualityHint]}」に下げますか？`,
                    `Running slowly (avg ${hud.qualityHintFps} fps). Lower the graphics quality to "${GRAPHICS_QUALITY_LABEL[hud.qualityHint]}"? `,
                  )}
                  <span className="text-amber-200/70">{tx('（見える範囲や当たり判定は変わりません）', '(View distance and hit detection stay the same.)')}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onAnswerQualityHint(true)}
                    className="px-3 py-1 rounded bg-amber-400 text-slate-950 font-semibold cursor-pointer"
                  >
                    {tx(`「${GRAPHICS_QUALITY_LABEL[hud.qualityHint]}」に下げる`, `Switch to ${GRAPHICS_QUALITY_LABEL[hud.qualityHint]}`)}
                  </button>
                  <button
                    type="button"
                    onClick={() => onAnswerQualityHint(false)}
                    className="px-3 py-1 rounded border border-slate-600 text-slate-300 cursor-pointer"
                  >
                    {tx('このままにする', 'Keep it')}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-300">{tx('描画品質', 'Graphics quality')}</span>
              <div className="flex gap-1 bg-slate-900 p-1 rounded border border-slate-800">
                {GRAPHICS_QUALITIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onUpdateSettings({ quality: q })}
                    className={`px-3 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                      settings.quality === q
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title={QUALITY_HELP[q]}
                  >
                    {GRAPHICS_QUALITY_LABEL[q]}
                  </button>
                ))}
              </div>
            </div>

            {hud.loadoutChangeable && (
              <div className="border-t border-slate-800 pt-3">
                <div className="text-[11px] text-slate-400 mb-1.5">
                  {tx('次の出撃武器（次の復活・次のラウンドから）', 'Next deploy weapon (from your next respawn or round)')}
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {PRIMARY_WEAPON_CATALOG.map((w, i) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onSelectNextPrimary(w.id)}
                      title={w.name}
                      aria-pressed={hud.nextPrimaryWeaponId === w.id}
                      className={`px-1 py-1.5 text-[11px] rounded border transition-colors cursor-pointer leading-tight ${
                        hud.nextPrimaryWeaponId === w.id
                          ? 'bg-sky-500 border-sky-400 text-slate-950 font-semibold'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="block font-mono-tabular opacity-70">[{i + 1}]</span>
                      {w.shortName}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-slate-800 pt-3">
              <div className="text-[11px] text-slate-400 mb-1.5">{tx('作戦ルール (出撃時設定 · 戦闘中変更不可)', 'Rules (set before deploying, fixed during play)')}</div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-tabular">
                <div className="bg-slate-900/80 border border-slate-800 rounded px-2 py-1 text-center">
                  <span className="text-slate-400">HUD </span>
                  <span className={settings.showHud ? 'text-sky-300 font-semibold' : 'text-slate-300'}>
                    {settings.showHud ? 'ON' : 'OFF'}
                  </span>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 rounded px-2 py-1 text-center">
                  <span className="text-slate-400">{tx('MAP敵 ', 'Enemies on map ')}</span>
                  <span className={settings.showEnemiesOnMap ? 'text-sky-300 font-semibold' : 'text-slate-300'}>
                    {settings.showEnemiesOnMap ? 'ON' : 'OFF'}
                  </span>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 rounded px-2 py-1 text-center">
                  <span className="text-slate-400">{tx('補給 ', 'Supplies ')}</span>
                  <span className={settings.supplyCrates ? 'text-sky-300 font-semibold' : 'text-amber-300 font-semibold'}>
                    {settings.supplyCrates ? 'ON' : 'OFF'}
                  </span>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 rounded px-2 py-1 text-center">
                  <span className="text-slate-400">FF </span>
                  <span className={settings.friendlyFire ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                    {settings.friendlyFire ? 'ON' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 px-4 bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-sm rounded-md transition-colors flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4" />
              {tx('作戦を再開', 'Resume')}
            </button>
            {online ? (
              <>
                <p className="text-[11px] text-amber-300/90 text-center">{tx('オンライン対戦中：この画面の間も試合は進んでいます', 'Online match: the game keeps running while this screen is open')}</p>
                <button
                  type="button"
                  onClick={online.host ? online.onBackToRoom : online.onLeave}
                  className="w-full py-2 px-4 text-slate-400 hover:text-slate-200 text-xs transition-colors"
                >
                  {online.host ? tx('試合を終了して部屋に戻る（全員）', 'End the match and return to the room (everyone)') : tx('試合から退出する', 'Leave the match')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onDeploy(hud.mode, hud.mapId, hud.primaryWeaponId)}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium text-sm rounded-md transition-colors flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  {tx('最初からやり直す', 'Restart')}
                </button>
                <button
                  type="button"
                  onClick={onReturnToMenu}
                  className="w-full py-2 px-4 text-slate-400 hover:text-slate-200 text-xs transition-colors"
                >
                  {tx('作戦選択画面へ戻る', 'Back to mission select')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'victory' || hud.phase === 'defeat' || hud.phase === 'draw') {
    const isWin = hud.phase === 'victory';
    const isDraw = hud.phase === 'draw';
    const elim = hud.mode === 'annihilation' ? hud.elimination : null;
    const m = Math.floor(hud.elapsedSec / 60);
    const s = hud.elapsedSec % 60;
    const activeMode = MODES.find((item) => item.id === hud.mode);
    const activeMap = MAP_CATALOG.find((item) => item.id === hud.mapId);
    const activeWeapon = PRIMARY_WEAPON_CATALOG.find((item) => item.id === hud.primaryWeaponId);

    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#04070d]/85">
        <div
          className={`bg-[#070d17] border rounded-lg p-8 w-full max-w-lg ${
            isWin ? 'border-sky-400/45' : isDraw ? 'border-slate-400/45' : 'border-rose-500/45'
          }`}
        >
          <div className="text-xs text-slate-400 mb-1">
            {activeMap?.name} · {activeMode?.title} · {activeWeapon?.name}
          </div>
          <h2
            className={`font-display text-4xl font-bold mb-2 ${
              isWin ? 'text-sky-300' : isDraw ? 'text-slate-200' : 'text-rose-400'
            }`}
          >
            {elim ? (isWin ? tx('勝利', 'Victory') : isDraw ? tx('引き分け', 'Draw') : tx('敗北', 'Defeat')) : isWin ? tx('作戦完了', 'Mission complete') : tx('作戦失敗', 'Mission failed')}
          </h2>
          {elim ? (
            <div className="mb-6">
              <div className="font-mono-tabular text-2xl font-bold">
                <span className="text-sky-300">{tx('味方', 'Allies')} {elim.allyScore}</span>
                <span className="text-slate-500 mx-2">−</span>
                <span className="text-rose-400">{elim.enemyScore} {tx('敵', 'Enemy')}</span>
              </div>
              <div className="flex gap-1.5 mt-2">
                {elim.history.map((r, i) => (
                  <span
                    key={i}
                    className={`text-[11px] font-mono-tabular px-1.5 py-0.5 rounded border ${
                      r === 'win'
                        ? 'border-sky-400/60 text-sky-300'
                        : r === 'loss'
                          ? 'border-rose-500/60 text-rose-300'
                          : 'border-slate-500/60 text-slate-300'
                    }`}
                  >
                    R{i + 1} {r === 'win' ? tx('勝', 'W') : r === 'loss' ? tx('負', 'L') : tx('分', 'D')}
                  </span>
                ))}
              </div>
              <div className="text-xs text-slate-400 mt-2">
                {tx(`${elim.teamSize}対${elim.teamSize} · ${elim.roundsToWin}本先取`, `${elim.teamSize} vs ${elim.teamSize} · first to ${elim.roundsToWin}`)}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-300 mb-6">
              {isWin
                ? tx('目標を達成し、戦域の制圧に成功した。', 'Objective achieved. The area is secured.')
                : tx('戦術行動不能。装備と進入経路を見直し再出撃せよ。', 'Out of action. Rethink your loadout and route, then go again.')}
            </p>
          )}

          <div className="grid grid-cols-3 gap-4 border-y border-slate-800 py-4 mb-6 font-mono-tabular">
            <div>
              <div className="text-xs text-slate-400">{tx('撃破数', 'Kills')}</div>
              <div className="text-2xl font-bold text-slate-100 mt-0.5">{hud.kills}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">{tx('ダウン数', 'Deaths')}</div>
              <div className="text-2xl font-bold text-slate-100 mt-0.5">{hud.deaths}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">{tx('作戦時間', 'Time')}</div>
              <div className="text-2xl font-bold text-slate-100 mt-0.5">
                {String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}
              </div>
            </div>
          </div>

          <div className="flex gap-3">
            {online ? (
              <button
                type="button"
                onClick={online.onBackToRoom}
                className="flex-1 py-2.5 px-4 bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-sm rounded-md transition-colors"
              >
                {tx('部屋に戻る', 'Back to room')}
              </button>
            ) : (
            <button
              type="button"
              onClick={() => onDeploy(hud.mode, hud.mapId, hud.primaryWeaponId)}
              className="flex-1 py-2.5 px-4 bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-sm rounded-md transition-colors"
            >
              {tx('再出撃する', 'Play again')}
            </button>
            )}
            <button
              type="button"
              onClick={online ? online.onLeave : onReturnToMenu}
              className="flex-1 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium text-sm rounded-md transition-colors"
            >
              {online ? tx('部屋から退出', 'Leave room') : tx('作戦・マップ選択へ', 'Back to mission & map select')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeModeObj = MODES.find((m) => m.id === selectedMode) ?? MODES[0];
  const activeMapObj = MAP_CATALOG.find((m) => m.id === selectedMap) ?? MAP_CATALOG[0];
  const activeWeaponObj =
    PRIMARY_WEAPON_CATALOG.find((w) => w.id === selectedWeapon) ?? PRIMARY_WEAPON_CATALOG[0];

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-5 lg:p-8 bg-gradient-to-r from-[#04070d]/92 via-[#04070d]/78 to-[#04070d]/55 overflow-y-auto">

      <main className="max-w-6xl w-full mx-auto my-auto py-4 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left: Map Selector + Mode Selector */}
        <section className="lg:col-span-7 space-y-5">
          <div>
            <h1 className="font-display text-3xl lg:text-4xl font-bold text-slate-100 tracking-tight text-balance">
              FLARE OPS
            </h1>
          </div>

          {/* 4-Map Selector */}
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 mb-2">
              <MapIcon className="w-3.5 h-3.5 text-teal-400" />
              <span>{tx('展開マップを選択', 'Choose a map')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MAP_CATALOG.map((mp) => {
                const isSel = mp.id === selectedMap;
                return (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() => onSelectMap(mp.id)}
                    className={`text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                      isSel
                        ? 'bg-teal-500/14 border-teal-400 text-slate-100'
                        : 'bg-[#070d17]/88 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-sm font-bold">{mp.name}</span>
                      <span className="text-[11px] font-mono-tabular text-sky-300/90 shrink-0" title={tx('殲滅戦の人数', 'Elimination team size')}>
                        {(() => {
                          const n = computeTeamSize(ELIMINATION_WALKABLE_AREA[mp.id], mp.id);
                          return tx(`殲滅 ${n}対${n}`, `Elim ${n}v${n}`);
                        })()}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-tabular text-teal-300/90 mt-0.5">
                      {tx('標高', 'Elevation')} {mp.elevationRange}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">{mp.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 8-Mode Selector */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2">{tx('作戦モードを選択', 'Choose a mode')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MODES.map((m) => {
                const Icon = m.icon;
                const isSelected = m.id === selectedMode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMode(m.id)}
                    className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-sky-500/12 border-sky-400 text-slate-100'
                        : 'bg-[#070d17]/88 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-display text-sm font-bold">{m.title}</span>
                      <Icon className={`w-4 h-4 ${isSelected ? 'text-sky-400' : 'text-slate-500'}`} />
                    </div>
                    <div className="text-[11px] text-slate-400 mb-1">{m.subtitle}</div>
                    <p className="text-[11px] text-slate-300 leading-snug">{m.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Weapon Loadout, Mission Briefing & Controls */}
        <aside className="lg:col-span-5 bg-[#070d17]/92 border border-slate-800 rounded-md p-5 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <div className="font-display text-lg font-bold text-slate-100">
              {activeMapObj.name} · {activeModeObj.title}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 mt-1">
              <span>
                {tx('勝利条件', 'Win')}: <span className="text-amber-300 font-medium">{activeModeObj.winCondition}</span>
              </span>
              <span className="text-teal-300 font-medium">{tx('主武装', 'Primary')}: {activeWeaponObj.name}</span>
            </div>
          </div>

          {/* 4-Weapon Loadout Selector */}
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-2">
              <span>{tx('主武装を選択 ([1] スロット · [2] P226 携行)', 'Choose a primary ([1] slot · [2] P226 sidearm)')}</span>
              <span className="text-[11px] font-normal text-amber-300">{activeWeaponObj.rangeLabel}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PRIMARY_WEAPON_CATALOG.map((w) => {
                const isSel = w.id === selectedWeapon;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onSelectWeapon(w.id)}
                    className={`text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                      isSel
                        ? 'bg-amber-500/12 border-amber-400 text-slate-100'
                        : 'bg-slate-900/75 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-xs font-bold truncate">{w.name}</span>
                    </div>
                    <div className="text-[10px] text-amber-300/90 mt-0.5">{w.category}</div>
                    <div className="flex items-center gap-2 text-[10px] font-mono-tabular text-slate-400 mt-1">
                      <span>{tx('威力', 'DMG')} {w.damageLabel}</span>
                      <span>·</span>
                      <span>{w.rpmLabel}RPM</span>
                      <span>·</span>
                      <span>{w.magLabel}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-2 leading-snug">{activeWeaponObj.summary}</p>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('移動 / ダッシュ', 'Move / sprint')}</span>
              <span className="font-mono-tabular text-slate-200">WASD / Shift</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('乗り越え / 小跳躍', 'Vault / hop')}</span>
              <span className="font-mono-tabular text-teal-300 font-semibold">Space</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('射撃 / 精密照準', 'Fire / aim')}</span>
              <span className="font-mono-tabular text-amber-300 font-semibold">{tx('左 / 右クリック', 'Left / right click')}</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('しゃがみ / 伏せ', 'Crouch / prone')}</span>
              <span className="font-mono-tabular text-teal-300 font-semibold">C / Z, X</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('左右リーン / 包帯', 'Lean / bandage')}</span>
              <span className="font-mono-tabular text-slate-200">Q, E / H</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('リロード / 切替', 'Reload / fire mode')}</span>
              <span className="font-mono-tabular text-slate-200">R / B</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('武器 / 回収', 'Weapon / pick up')}</span>
              <span className="font-mono-tabular text-slate-200">1, 2 / F</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('手榴弾 / スモーク', 'Frag / smoke')}</span>
              <span className="font-mono-tabular text-amber-300 font-semibold">G / T</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('ポーズメニュー', 'Pause menu')}</span>
              <span className="font-mono-tabular text-slate-200">Esc</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/60 pb-1">
              <span className="text-slate-400">{tx('スコープ倍率 (M110)', 'Scope zoom (M110)')}</span>
              <span className="font-mono-tabular text-slate-200">{tx('ホイール', 'Wheel')}</span>
            </div>
          </div>

          {/* Pre-Match Tactical Rules & HUD Options */}
          <div className="bg-slate-900/75 border border-slate-800 rounded-md p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300 pb-1 border-b border-slate-800/80">
              <span>{tx('作戦ルール・表示オプション', 'Rules & display')}</span>
              <span className="text-[10px] font-normal text-slate-400">{tx('出撃前設定', 'Before deploying')}</span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-200 font-medium">{tx('描画品質', 'Graphics quality')}</div>
              </div>
              <div className="flex gap-1 bg-[#060b14] p-0.5 rounded border border-slate-800 shrink-0">
                {GRAPHICS_QUALITIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    title={QUALITY_HELP[q]}
                    onClick={() => onUpdateSettings({ quality: q })}
                    className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                      settings.quality === q
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {GRAPHICS_QUALITY_LABEL[q]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-200 font-medium">{tx('HUD表示', 'HUD')}</div>
              </div>
              <div className="flex gap-1 bg-[#060b14] p-0.5 rounded border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ showHud: true })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    settings.showHud
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ showHud: false })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    !settings.showHud
                      ? 'bg-slate-600 text-slate-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-200 font-medium">{tx('MAP上の敵表示', 'Enemies on map')}</div>
              </div>
              <div className="flex gap-1 bg-[#060b14] p-0.5 rounded border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ showEnemiesOnMap: true })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    settings.showEnemiesOnMap
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ showEnemiesOnMap: false })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    !settings.showEnemiesOnMap
                      ? 'bg-slate-600 text-slate-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-200 font-medium">{tx('補給物資（アイテム）', 'Supply crates')}</div>
              </div>
              <div className="flex gap-1 bg-[#060b14] p-0.5 rounded border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ supplyCrates: true })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    settings.supplyCrates
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ supplyCrates: false })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    !settings.supplyCrates
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>

            {selectedMode === 'ctf' && (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-200 font-medium">{tx('制限時間（CTF）', 'Time limit (CTF)')}</div>
                </div>
                <div className="flex gap-0.5 bg-[#060b14] p-0.5 rounded border border-slate-800 shrink-0">
                  {GAME_TUNING.ctf.timeLimitChoicesMin.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onUpdateSettings({ ctfTimeLimitMin: min })}
                      className={`px-1.5 py-1 text-[11px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                        settings.ctfTimeLimitMin === min
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {min === 0 ? tx('なし', 'None') : tx(`${min}分`, `${min} min`)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-200 font-medium">{tx('フレンドリーファイヤ', 'Friendly fire')}</div>
              </div>
              <div className="flex gap-1 bg-[#060b14] p-0.5 rounded border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ friendlyFire: true })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    settings.friendlyFire
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ friendlyFire: false })}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    !settings.friendlyFire
                      ? 'bg-slate-600 text-slate-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDeploy(selectedMode, selectedMap, selectedWeapon)}
            className="w-full py-3 px-6 bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-base rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            {tx('出撃する', 'Deploy')}
          </button>
        </aside>
      </main>

      <footer className="max-w-6xl w-full mx-auto pt-3 border-t border-slate-800/70 flex items-center justify-end text-xs text-slate-500">
        <span>{activeMapObj.name} ({activeMapObj.subtitle}) · {activeMapObj.elevationRange}</span>
      </footer>
    </div>
  );
});
