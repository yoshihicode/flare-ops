import React from 'react';
import { GRAPHICS_QUALITY_LABEL, HudState, PRIMARY_WEAPON_CATALOG } from '../game/types';
import { Minimap } from './Minimap';
import { tx } from '../i18n';

interface TacticalHudProps {
  hud: HudState;
  showHud: boolean;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Row of person icons: filled = alive, hollow = down. */
const TeamIcons: React.FC<{ alive: number; total: number; color: string }> = ({ alive, total, color }) => (
  <span className="flex items-center gap-[2px]">
    {Array.from({ length: total }, (_, i) => (
      <svg key={i} width="8" height="13" viewBox="0 0 8 13" aria-hidden="true">
        <g fill={i < alive ? color : 'none'} stroke={i < alive ? color : '#475569'} strokeWidth="1">
          <circle cx="4" cy="2.4" r="1.9" />
          <path d="M1 12.4V7.2a3 3 0 0 1 6 0v5.2z" />
        </g>
      </svg>
    ))}
  </span>
);

/** Body silhouette: limbs coloured by wound (red fresh, amber bandaged), chest by plate state. */
const WoundSilhouette: React.FC<{ arm: number; leg: number; armorRatio: number }> = ({ arm, leg, armorRatio }) => {
  const limb = (w: number) => (w >= 1 ? '#f43f5e' : w > 0 ? '#f59e0b' : '#64748b');
  const chest = armorRatio > 0.5 ? '#38bdf8' : armorRatio > 0 ? '#7dd3fc' : '#64748b';
  return (
    <svg width="26" height="44" viewBox="0 0 26 44" aria-label={tx('負傷部位', 'Wounds')}>
      <circle cx="13" cy="5" r="3.6" fill="#64748b" />
      <rect x="8" y="10" width="10" height="9" rx="2" fill={chest} />
      <rect x="8.5" y="19.5" width="9" height="6" rx="1.5" fill="#64748b" />
      <rect x="2.5" y="10.5" width="4" height="14" rx="2" fill={limb(arm)} />
      <rect x="19.5" y="10.5" width="4" height="14" rx="2" fill={limb(arm)} />
      <rect x="8.5" y="26.5" width="4" height="16" rx="2" fill={limb(leg)} />
      <rect x="13.5" y="26.5" width="4" height="16" rx="2" fill={limb(leg)} />
    </svg>
  );
};

/** While down: the primary for the next deploy, picked with 1–5 (also in the pause menu). */
const NextLoadout: React.FC<{ hud: HudState }> = ({ hud }) => (
  <div className="mt-2.5 pt-2 border-t border-slate-700/70">
    <div className="text-[11px] text-slate-400 mb-1">{tx('次の出撃武器 · [1]〜[5] で変更', 'Next deploy weapon · [1]–[5] to change')}</div>
    <div className="flex gap-1 justify-center">
      {PRIMARY_WEAPON_CATALOG.map((w, i) => (
        <span
          key={w.id}
          className={`px-2 py-1 rounded text-[11px] font-mono-tabular whitespace-nowrap ${
            hud.nextPrimaryWeaponId === w.id ? 'bg-sky-500 text-slate-950 font-semibold' : 'bg-slate-800/80 text-slate-400'
          }`}
        >
          {i + 1} {w.shortName}
        </span>
      ))}
    </div>
  </div>
);

export const TacticalHud: React.FC<TacticalHudProps> = React.memo(({ hud, showHud: showHudSetting }) => {
  const elim = hud.mode === 'annihilation' ? hud.elimination : null;
  // Spectating after death in elimination: only the spectator info, survivors, clock and score.
  const spectating = elim !== null && elim.spectating !== null;
  const ownStatus = !spectating && !(elim && hud.hp <= 0);
  const showHud = showHudSetting && ownStatus;
  const yawDeg = ((-hud.playerYawRad * 180) / Math.PI) % 360;
  const heading = ((yawDeg % 360) + 360) % 360;
  const hpRatio = hud.maxHp > 0 ? Math.max(0, Math.min(1, hud.hp / hud.maxHp)) : 1;
  const lowHpSeverity = hpRatio < 0.75 ? (0.75 - hpRatio) / 0.75 : 0;

  return (
    <div className="fixed inset-0 pointer-events-none z-20 text-slate-100">
      {/* Mouse not captured: browsers refuse it without a recent click, which is usual for guests because
          the host starts the match. The engine captures it on any click, so this lets clicks through. */}
      {!hud.pointerLocked && hud.phase === 'playing' && (
        <div role="status" className="click-to-start absolute inset-0 z-10 bg-[#04070d]/45">
          <div className="absolute top-[62%] left-1/2 -translate-x-1/2 -translate-y-1/2 bg-sky-400 text-slate-950 text-center px-10 py-5 rounded-lg shadow-2xl whitespace-nowrap">
            <div className="font-display text-3xl font-bold">{tx('クリックして操作開始', 'Click to start playing')}</div>
            <div className="mt-1 text-sm font-semibold">{tx('画面のどこでもクリックできます', 'Click anywhere on the screen')}</div>
          </div>
        </div>
      )}

      {/* Low-Health Progressive Vignette (always visible even when HUD is OFF) */}
      {ownStatus && lowHpSeverity > 0.01 && (
        <div
          className={`absolute inset-0 transition-opacity duration-200 ${
            hud.hp <= 35 ? 'animate-pulse' : ''
          }`}
          style={{
            opacity: Math.min(0.9, 0.16 + lowHpSeverity * 0.72),
            background: `radial-gradient(circle at center, transparent ${Math.round(
              68 - lowHpSeverity * 24
            )}%, rgba(159, 18, 57, ${0.42 + lowHpSeverity * 0.42}) 100%)`,
          }}
        />
      )}

      {/* Damage Vignette (always visible even when HUD is OFF) */}
      {ownStatus && hud.damageFlash > 0.02 && (
        <div
          className="absolute inset-0 transition-opacity duration-75"
          style={{
            opacity: hud.damageFlash * 0.72,
            background:
              'radial-gradient(circle at center, transparent 44%, rgba(225, 29, 72, 0.62) 100%)',
          }}
        />
      )}

      {/* Directional Damage Indicator (always visible even when HUD is OFF) */}
      {ownStatus && hud.damageFlash > 0.15 && hud.damageDirectionDeg !== null && (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44"
          style={{
            transform: `translate(-50%, -50%) rotate(${hud.damageDirectionDeg}deg)`,
            opacity: Math.min(1, hud.damageFlash),
          }}
        >
          <div className="mx-auto w-10 h-2 bg-rose-500 rounded-sm" />
        </div>
      )}

      {/* Bleeding Edge Warning Tint (always visible even when HUD is OFF) */}
      {ownStatus && hud.bleeding && (
        <div
          className="absolute inset-0 animate-pulse"
          style={{
            background:
              'radial-gradient(circle at center, transparent 60%, rgba(190, 18, 60, 0.38) 100%)',
          }}
        />
      )}

      {/* Pre-Match Countdown Overlay */}
      {hud.countdownSec > 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="bg-[#060b14]/88 border border-sky-400/45 rounded-lg px-10 py-6 text-center">
            <div className="text-[11px] font-mono-tabular tracking-[0.22em] text-sky-400 uppercase mb-1">
              DEPLOYMENT SEQUENCE
            </div>
            {elim && (
              <div className="text-xs text-slate-300 mb-2">{tx(`ROUND ${elim.round} · ${elim.teamSize}対${elim.teamSize}`, `ROUND ${elim.round} · ${elim.teamSize} vs ${elim.teamSize}`)}</div>
            )}
            <div className="font-display font-mono-tabular text-7xl font-bold text-amber-300 leading-none my-2">
              {hud.countdownSec}
            </div>
            <div className="text-xs text-slate-300 mt-3">
              {tx('装備', 'Weapon')}: <span className="text-sky-300 font-medium">{hud.weapon.name}</span> · {tx('マウスで周辺視認可能', 'Look around with the mouse')}
            </div>
          </div>
        </div>
      )}

      {/* Brief Mission Start Banner */}
      {hud.countdownSec === 0 && hud.goBannerTimer > 0 && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="bg-[#060b14]/90 border border-teal-400/60 rounded-md px-8 py-3 text-center">
            <div className="text-[10px] font-mono-tabular tracking-[0.25em] text-teal-300">
              WEAPONS FREE
            </div>
            <div className="font-display text-2xl font-bold text-slate-100 mt-0.5">
              {tx('作戦開始', 'Mission start')}
            </div>
          </div>
        </div>
      )}

      {/* Respawn Wait Countdown Overlay */}
      {hud.respawnTimerSec > 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="bg-[#060b14]/88 border border-rose-500/50 rounded-lg px-9 py-5 text-center">
            <div className="text-[11px] font-mono-tabular tracking-[0.2em] text-rose-400 uppercase mb-1">
              KIA — REDEPLOY PENALTY
            </div>
            <div className="text-xs text-slate-300 mb-1.5">{tx('戦線離脱 · 再出撃待機中', 'Out of action · waiting to redeploy')}</div>
            <div className="font-display font-mono-tabular text-5xl font-bold text-rose-300 leading-none my-1.5">
              {hud.respawnTimerSec}
              <span className="text-lg text-slate-400 ml-1">s</span>
            </div>
            {hud.loadoutChangeable && <NextLoadout hud={hud} />}
          </div>
        </div>
      )}

      {/* Elimination: round score, survivors and round clock (also shown while spectating) */}
      {showHudSetting && elim && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
          <div className="bg-[#060b14]/88 border border-slate-700/80 rounded-md px-4 py-2 flex items-center gap-4 text-xs">
            {ownStatus && (
              <span className="font-mono-tabular text-sky-300 w-10 text-center">{Math.round(heading)}°</span>
            )}
            <span className="font-semibold text-slate-200 whitespace-nowrap">ROUND {elim.round}</span>
            <TeamIcons alive={elim.aliveAllies} total={elim.teamSize} color="#38bdf8" />
            <span className="font-mono-tabular text-base font-bold">
              <span className="text-sky-300">{elim.allyScore}</span>
              <span className="text-slate-500 mx-1.5">−</span>
              <span className="text-rose-400">{elim.enemyScore}</span>
            </span>
            <TeamIcons alive={elim.aliveEnemies} total={elim.teamSize} color="#f43f5e" />
            <span
              className={`font-mono-tabular font-semibold ${
                elim.roundTimeLeftSec <= 60 ? 'text-amber-300' : 'text-slate-300'
              }`}
            >
              {formatTime(elim.roundTimeLeftSec)}
            </span>
          </div>
          <div className="text-[10px] text-slate-400 font-mono-tabular">
            {tx(`${elim.roundsToWin}本先取 · 最大${elim.maxRounds}ラウンド`, `First to ${elim.roundsToWin} · max ${elim.maxRounds} rounds`)}
            {elim.radarActive && <span className="text-amber-300 font-semibold ml-2">{tx('レーダー掃射中', 'Radar sweep active')}</span>}
          </div>
        </div>
      )}

      {/* Elimination: round result banner */}
      {elim && elim.roundBanner && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`bg-[#060b14]/92 border rounded-md px-10 py-4 text-center ${
              elim.roundBanner === 'win'
                ? 'border-sky-400/70'
                : elim.roundBanner === 'loss'
                  ? 'border-rose-500/70'
                  : 'border-slate-400/70'
            }`}
          >
            <div className="text-[10px] font-mono-tabular tracking-[0.25em] text-slate-400">ROUND {elim.round}</div>
            <div
              className={`font-display text-3xl font-bold mt-1 ${
                elim.roundBanner === 'win'
                  ? 'text-sky-300'
                  : elim.roundBanner === 'loss'
                    ? 'text-rose-400'
                    : 'text-slate-200'
              }`}
            >
              {elim.roundBanner === 'win' ? tx('ラウンド勝利', 'Round won') : elim.roundBanner === 'loss' ? tx('ラウンド敗北', 'Round lost') : tx('引き分け', 'Draw')}
            </div>
            <div className="font-mono-tabular text-sm text-slate-300 mt-1">
              {tx('味方', 'Allies')} {elim.allyScore} − {elim.enemyScore} {tx('敵', 'Enemy')}
            </div>
          </div>
        </div>
      )}

      {/* Elimination: spectator bar */}
      {elim && elim.spectating && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2">
          <div className="bg-[#060b14]/90 border border-sky-400/40 rounded-md px-5 py-2.5 text-center min-w-64">
            <div className="text-xs text-slate-400">{tx('観戦中', 'Spectating')}</div>
            <div className="font-display text-lg font-bold text-slate-100">
              {elim.spectating.name}
              <span className="text-xs font-normal text-slate-400 ml-2">{elim.spectating.weapon}</span>
              <span className="font-mono-tabular text-sm text-sky-300 ml-3">
                HP {elim.spectating.hp}/{elim.spectating.maxHp}
              </span>
              <span className="font-mono-tabular text-sm text-slate-300 ml-3">{tx('弾', 'Ammo')} {elim.spectating.ammo}</span>
            </div>
            {elim.spectating.status && <div className="text-xs text-amber-300">{elim.spectating.status}</div>}
            <div className="text-[11px] text-slate-400 mt-1">
              {tx('左/右クリック・Q/E: 切替', 'Left/right click, Q/E: switch')}
              {elim.canFastForward === false ? '' : elim.fastForward ? tx(' · [Tab] 2倍速中', ' · [Tab] 2x speed on') : tx(' · [Tab] 2倍速', ' · [Tab] 2x speed')}
              {hud.loadoutChangeable && <NextLoadout hud={hud} />}
            </div>
          </div>
        </div>
      )}
      {elim && !elim.spectating && hud.hp <= 0 && !elim.roundBanner && hud.countdownSec === 0 && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 bg-[#060b14]/90 border border-rose-500/40 rounded-md px-5 py-2.5 text-sm text-rose-300">
          {tx('戦闘不能 — 次のラウンドまで待機', 'Down — wait for the next round')}
          {hud.loadoutChangeable && <NextLoadout hud={hud} />}
        </div>
      )}

      {/* Top Center: Compass & Mode Objective Bar */}
      {showHud && !elim && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        {/* Minimal Compass Tape */}
        <div className="bg-[#060b14]/85 border border-sky-400/20 rounded-md px-4 py-1.5 flex items-center gap-4 text-xs font-mono-tabular">
          <span className="text-slate-400">{tx('方位', 'Heading')}</span>
          <span className="text-sky-300 font-semibold w-10 text-center">{Math.round(heading)}°</span>
          {hud.objectives.slice(0, 3).map((obj) => (
            <div key={obj.label} className="flex items-center gap-1.5 border-l border-slate-800 pl-3">
              <span className="font-medium" style={{ color: obj.color }}>
                {obj.label}
              </span>
              <span className="text-slate-400">{obj.distance}m</span>
              <span className="text-slate-300 text-[10px]">
                {Math.abs(obj.angleDeg) < 18
                  ? '▲'
                  : obj.angleDeg > 0
                    ? '▶'
                    : '◀'}
              </span>
            </div>
          ))}
        </div>

        {/* Mode Specific Objective Strip */}
        <div className="bg-[#060b14]/88 border border-slate-700/80 rounded-md px-4 py-2 flex items-center gap-5 text-xs">
          <span className="font-mono-tabular text-slate-400">{formatTime(hud.elapsedSec)}</span>

          {hud.mode === 'ctf' && (
            <div className="flex items-center gap-4 font-mono-tabular whitespace-nowrap">
              {hud.ctf.timeLeftSec !== null && (
                <span className={hud.ctf.timeLeftSec <= 60 ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                  {tx('残り', 'Time')} {formatTime(hud.ctf.timeLeftSec)}
                </span>
              )}
              <span className="text-sky-300 font-semibold">{tx('味方', 'Allies')} {hud.ctf.allyScore}</span>
              <span className="text-slate-500">/ {hud.ctf.targetScore}</span>
              <span className="text-rose-400 font-semibold">{tx('敵', 'Enemy')} {hud.ctf.enemyScore}</span>
              {(['ally', 'enemy'] as const).map((side) => (
                <span key={side} className="flex items-center gap-1 border-l border-slate-700 pl-3">
                  <span className="text-[10px] text-slate-400">{side === 'ally' ? tx('自軍旗', 'Our flag') : tx('敵軍旗', 'Enemy flag')}</span>
                  {hud.ctf.flags
                    .filter((f) => f.owner === side)
                    .map((f) => (
                      <span
                        key={f.id}
                        title={{ home: tx('拠点', 'At base'), carried: tx('運搬中', 'Carried'), dropped: tx('落下', 'Dropped'), captured: tx('奪取済み', 'Captured') }[f.state]}
                        className={`inline-block w-2.5 h-3.5 rounded-[1px] ${
                          f.state === 'captured'
                            ? 'bg-slate-700'
                            : f.state === 'carried'
                              ? 'bg-amber-400 animate-pulse'
                              : f.state === 'dropped'
                                ? 'border border-amber-400 ' + (side === 'ally' ? 'bg-sky-900' : 'bg-rose-900')
                                : side === 'ally'
                                  ? 'bg-sky-400'
                                  : 'bg-rose-500'
                        }`}
                      />
                    ))}
                </span>
              ))}
              {hud.ctf.carryingEnemyFlag && (
                <span className="text-amber-400 font-semibold border-l border-slate-700 pl-3">{tx('敵フラッグ運搬中 — 自陣ゴールへ', 'Carrying the enemy flag — bring it home')}</span>
              )}
              {hud.ctf.spawnProtectSec > 0 && (
                <span className="text-emerald-300 border-l border-slate-700 pl-3">{tx('復活直後の保護中（撃つと解除）', 'Spawn protection (ends when you fire)')}</span>
              )}
              {hud.ctf.zoneWarning && (
                <span className="text-rose-300 font-semibold border-l border-slate-700 pl-3">{tx('敵の出現地点には入れません', 'You cannot enter the enemy spawn')}</span>
              )}
            </div>
          )}

          {hud.mode === 'domination' && (
            <div className="flex items-center gap-4 font-mono-tabular">
              <span className="text-sky-300 font-semibold">{tx('味方', 'Allies')} {hud.domination.allyScore}</span>
              <div className="flex items-center gap-2">
                {hud.domination.zones.map((z) => {
                  const color =
                    z.owner === 'ally'
                      ? 'border-sky-400 text-sky-300 bg-sky-500/15'
                      : z.owner === 'enemy'
                        ? 'border-rose-500 text-rose-300 bg-rose-500/15'
                        : 'border-slate-600 text-slate-300 bg-slate-800/40';
                  return (
                    <span
                      key={z.id}
                      className={`px-2 py-0.5 border rounded text-[11px] font-semibold ${color}`}
                    >
                      {z.id} {z.contested ? tx('交戦', 'Contested') : `${Math.abs(z.progress)}%`}
                    </span>
                  );
                })}
              </div>
              <span className="text-rose-400 font-semibold">{tx('敵', 'Enemy')} {hud.domination.enemyScore}</span>
              <span className="text-slate-500">{tx('目標', 'Target')} {hud.domination.targetScore}</span>
            </div>
          )}

          {hud.mode === 'extraction' && (
            <div className="flex items-center gap-4">
              <span className="font-mono-tabular text-amber-400 font-semibold">
                {tx('機密データ', 'Intel')} {hud.extraction.intelCollected} / {hud.extraction.intelTotal}
              </span>
              {hud.extraction.extractActive ? (
                <span className="font-mono-tabular text-teal-300 font-semibold">
                  {hud.extraction.inExtractZone
                    ? tx(`脱出ヘリ待機中 ${hud.extraction.extractProgressSec.toFixed(1)}s / ${hud.extraction.extractRequiredSec}s`, `Extraction ${hud.extraction.extractProgressSec.toFixed(1)}s / ${hud.extraction.extractRequiredSec}s`)
                    : tx('北側脱出地点へ移動せよ', 'Move to the north extraction point')}
                </span>
              ) : (
                <span className="text-slate-300">{tx('機密データコアを全て回収せよ', 'Collect every intel core')}</span>
              )}
            </div>
          )}

          {hud.mode === 'defense' && (
            <div className="flex items-center gap-4">
              <span className="font-semibold text-sky-300">
                {tx('拠点防御', 'Defense')} · WAVE {hud.defense.wave}/{hud.defense.totalWaves}
              </span>
              <div className="flex items-center gap-2 font-mono-tabular">
                <span className={hud.defense.coreUnderAttack ? 'text-rose-400 font-semibold' : 'text-teal-300'}>
                  {tx('コア', 'Core')} {hud.defense.coreHp}/{hud.defense.coreMaxHp}
                </span>
                <div className="w-20 h-1.5 bg-slate-800 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.defense.coreUnderAttack ? 'bg-rose-500' : 'bg-sky-400'
                    }`}
                    style={{
                      width: `${Math.max(0, Math.min(100, (hud.defense.coreHp / hud.defense.coreMaxHp) * 100))}%`,
                    }}
                  />
                </div>
              </div>
              <span className="font-mono-tabular text-rose-400">
                {tx('残敵', 'Enemies left')}: {hud.defense.remainingEnemies}/{hud.defense.totalWaveEnemies}
              </span>
            </div>
          )}

          {hud.mode === 'foxhunt' && (
            <div className="flex items-center gap-4">
              <span className="font-semibold text-amber-300">{tx('キツネ狩り · 単独逃走', 'Fox Hunt · solo escape')}</span>
              <span className="font-mono-tabular text-teal-300 font-semibold">
                {hud.foxhunt.inExtractZone
                  ? tx(`脱出ゲート確保中 ${hud.foxhunt.escapedSec.toFixed(1)}s / ${hud.foxhunt.requiredSec}s`, `Holding the exit gate ${hud.foxhunt.escapedSec.toFixed(1)}s / ${hud.foxhunt.requiredSec}s`)
                  : tx(`脱出地点まで ${hud.foxhunt.extractDistance}m`, `Exit ${hud.foxhunt.extractDistance}m`)}
              </span>
              <span
                className={`font-mono-tabular ${
                  hud.foxhunt.huntedAlert ? 'text-rose-400 font-semibold' : 'text-slate-400'
                }`}
              >
                {hud.foxhunt.huntedAlert
                  ? tx('逆探知警戒中！', 'You are being traced!')
                  : tx(`レーダー掃射 ${hud.foxhunt.radarScanInSec}s`, `Radar sweep in ${hud.foxhunt.radarScanInSec}s`)}
              </span>
            </div>
          )}

          {hud.mode === 'tdm' && (
            <div className="flex items-center gap-4 font-mono-tabular">
              <span className="font-semibold text-sky-300 font-sans">{tx('チームデスマッチ', 'Team Deathmatch')}</span>
              <span className="text-sky-300 font-semibold">{tx('味方', 'Allies')} {hud.tdm.allyScore}</span>
              <span className="text-slate-500">/ {hud.tdm.targetScore}</span>
              <span className="text-rose-400 font-semibold">{tx('敵', 'Enemy')} {hud.tdm.enemyScore}</span>
            </div>
          )}

          {hud.mode === 'ffa' && (
            <div className="flex items-center gap-4 font-mono-tabular">
              <span className="font-semibold text-amber-300 font-sans">{tx('フリーフォーオール', 'Free-for-all')}</span>
              <span className="text-sky-300 font-semibold">
                {tx('自分', 'You')} {hud.ffa.playerKills} / {hud.ffa.targetScore}
              </span>
              <span className="text-amber-300">
                {tx(`${hud.ffa.playerRank}位 / ${hud.ffa.totalCombatants}人`, `Rank ${hud.ffa.playerRank} / ${hud.ffa.totalCombatants}`)}
              </span>
              <span className="text-rose-400">{tx('首位', 'Leader')} {hud.ffa.leaderKills}</span>
            </div>
          )}

          <span className="font-mono-tabular text-slate-400 border-l border-slate-800 pl-3">
            {tx('撃破', 'Kills')} {hud.kills}
          </span>
        </div>
      </div>
      )}

      {/* Top Left: Kill Feed */}
      {showHud && (
        <div className="absolute top-4 left-4 flex flex-col gap-1.5 max-w-xs">
          {hud.killFeed.map((entry) => (
            <div
              key={entry.id}
              className="bg-[#060b14]/85 border border-slate-800 rounded px-3 py-1 text-xs flex items-center gap-2"
            >
              <span className={entry.isAlly ? 'text-sky-300' : 'text-rose-400'}>
                {entry.text}
              </span>
              {entry.isHeadshot && (
                <span className="text-[10px] text-amber-400 font-mono-tabular">HS</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Top Right: Minimap */}
      {showHudSetting && (showHud || spectating) && (
        <div className="absolute top-4 right-4">
          <Minimap hud={hud} />
          {hud.net && (
            <div
              className={`mt-1.5 px-2 py-1 rounded border text-[11px] font-mono-tabular bg-[#04070d]/80 ${
                hud.net.quality === 'good'
                  ? 'border-emerald-500/40 text-emerald-300'
                  : hud.net.quality === 'fair'
                    ? 'border-amber-500/50 text-amber-300'
                    : 'border-rose-500/60 text-rose-300'
              }`}
              title={tx('F8 で詳細', 'F8 for details')}
            >
              <div className="flex justify-between gap-2">
                <span>{hud.net.role === 'host' ? tx('ホスト', 'Host') : tx('オンライン', 'Online')} · {tx(`${hud.net.players}人`, `${hud.net.players} players`)}</span>
                <span>
                  {hud.net.pingMs === null ? 'ping —' : `ping ${hud.net.pingMs}ms`}
                  {hud.net.role === 'client' && ` · ${hud.net.snapHz.toFixed(0)}/s`}
                </span>
              </div>
              {hud.net.note && <div className="text-[10px] mt-0.5 leading-tight">{hud.net.note}</div>}
            </div>
          )}
        </div>
      )}

      {/* Frame rate stayed low: point to the quality setting in the pause menu */}
      {hud.qualityHint && hud.phase === 'playing' && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 rounded border border-amber-500/50 bg-slate-950/80 px-3 py-1.5 text-[11px] text-amber-100 whitespace-nowrap">
          {tx(
            `動作が重いようです（平均 ${hud.qualityHintFps} fps）— Esc のメニューで描画品質を「${GRAPHICS_QUALITY_LABEL[hud.qualityHint]}」に下げられます`,
            `Running slowly (avg ${hud.qualityHintFps} fps) — lower the graphics quality to "${GRAPHICS_QUALITY_LABEL[hud.qualityHint]}" in the Esc menu`,
          )}
        </div>
      )}

      {/* Center Lower: Interact / Action Progress Prompt */}
      <div className="absolute bottom-36 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        {showHud && hud.interactPrompt && (
          <div className="bg-[#060b14]/90 border border-teal-400/50 text-teal-200 px-4 py-1.5 rounded text-xs font-medium">
            {hud.interactPrompt}
          </div>
        )}

        {showHud && hud.bandaging && (
          <div className="bg-[#060b14]/92 border border-amber-400/50 px-4 py-2 rounded w-56">
            <div className="flex justify-between text-xs text-amber-300 mb-1">
              <span>{tx('止血・応急処置中', 'Treating wounds')}</span>
              <span className="font-mono-tabular">{Math.round(hud.bandageProgress * 100)}%</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${hud.bandageProgress * 100}%` }}
              />
            </div>
          </div>
        )}

        {showHud && hud.lootProgress !== null && (
          <div className="bg-[#060b14]/92 border border-teal-400/50 px-4 py-2 rounded w-56">
            <div className="flex justify-between text-xs text-teal-300 mb-1">
              <span>{hud.lootLabel ?? tx('回収中', 'Collecting')}{tx('（動くと中断）', ' (moving cancels)')}</span>
              <span className="font-mono-tabular">{Math.round(hud.lootProgress * 100)}%</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-teal-400" style={{ width: `${hud.lootProgress * 100}%` }} />
            </div>
          </div>
        )}

        {showHud && !hud.weapon.reloading && hud.weapon.mag === 0 && hud.weapon.reserve > 0 && (
          <div className="bg-[#060b14]/92 border border-amber-400/60 text-amber-300 px-3.5 py-1 rounded text-xs font-medium">
            {tx('[R] マガジン空 — リロード', '[R] Empty — reload')}
          </div>
        )}

        {showHud && hud.weapon.reloading && (
          <div className="bg-[#060b14]/92 border border-sky-400/40 px-4 py-1.5 rounded w-48">
            <div className="flex justify-between text-xs text-sky-300 mb-1">
              <span>{tx('リロード中', 'Reloading')}</span>
              <span className="font-mono-tabular">{Math.round(hud.weapon.reloadProgress * 100)}%</span>
            </div>
            {hud.weapon.reloadDiscard > 0 && (
              <div className="text-[10px] text-amber-300 mb-1">{tx(`残り${hud.weapon.reloadDiscard}発のマガジンを破棄`, `Dropping a magazine with ${hud.weapon.reloadDiscard} rounds left`)}</div>
            )}
            <div className="h-1 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-sky-400"
                style={{ width: `${hud.weapon.reloadProgress * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Left: Stance, Health, Bleeding, Stamina */}
      {showHud && (
        <div className="absolute bottom-5 left-5 bg-[#060b14]/88 border border-sky-400/25 rounded-md p-3.5 w-64">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2.5">
            {/* Tactical Stance SVG Silhouette */}
            <svg width="24" height="24" viewBox="0 0 24 24" className="text-sky-300 shrink-0">
              {hud.stance === 'stand' && (
                <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="4.5" r="2" />
                  <path d="M12 7v7m0-5l-3.5 3m3.5-3l3.5 3M12 14l-2.5 6.5M12 14l2.5 6.5" />
                </g>
              )}
              {hud.stance === 'crouch' && (
                <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="8.5" r="2" />
                  <path d="M12 11v4.5m0-3l-3.5 2m3.5-2l3.5 2M12 15.5l-3.5 2.5v2.5M12 15.5l3 2.5-1 2.5" />
                </g>
              )}
              {hud.stance === 'prone' && (
                <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="19" cy="15.5" r="1.8" />
                  <path d="M16.5 16.5H6l-2.5 2m11-2l2 2.5" />
                </g>
              )}
            </svg>
            {hud.lean !== 0 && (
              <div className="text-[11px] text-slate-400">{hud.lean < 0 ? tx('左リーン', 'Lean left') : tx('右リーン', 'Lean right')}</div>
            )}
          </div>

          <div className="text-right font-mono-tabular">
            <span className={`text-xl font-bold ${hud.hp <= 30 ? 'text-rose-400' : 'text-slate-100'}`}>
              {hud.hp}
            </span>
            <span className="text-xs text-slate-500 ml-1">HP</span>
          </div>
        </div>

        {/* HP Bar */}
        <div className="h-2 bg-slate-900 border border-slate-800 rounded-sm overflow-hidden mb-2">
          <div
            className={`h-full transition-all duration-100 ${
              hud.hp <= 30 ? 'bg-rose-500' : hud.hp <= 60 ? 'bg-amber-400' : 'bg-sky-400'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
          />
        </div>

        {/* Stamina Bar */}
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
          <span>{tx('スタミナ', 'Stamina')}</span>
          <span className="font-mono-tabular">{hud.stamina}%</span>
        </div>
        <div className="h-1 bg-slate-900 rounded-sm overflow-hidden mb-2.5">
          <div
            className="h-full bg-teal-400"
            style={{ width: `${hud.stamina}%` }}
          />
        </div>

        {/* Chest plate & limb wounds */}
        <div className="flex items-center gap-3 border-t border-slate-800/80 pt-2 mb-2">
          <WoundSilhouette arm={hud.wounds.arm} leg={hud.wounds.leg} armorRatio={hud.armor / Math.max(1, hud.armorMax)} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>{tx('防弾プレート', 'Armor plate')}</span>
              <span className="font-mono-tabular">{hud.armor}</span>
            </div>
            <div className="h-1 bg-slate-900 rounded-sm overflow-hidden mb-1.5">
              <div className="h-full bg-sky-300" style={{ width: `${(hud.armor / Math.max(1, hud.armorMax)) * 100}%` }} />
            </div>
            <div className="text-[11px] leading-tight">
              {hud.wounds.leg >= 1 && <div className="text-rose-400">{tx('脚負傷 — 移動低下・ダッシュ不可', 'Leg wound — slower, no sprint')}</div>}
              {hud.wounds.leg > 0 && hud.wounds.leg < 1 && <div className="text-amber-300">{tx('脚負傷（処置済み）', 'Leg wound (treated)')}</div>}
              {hud.wounds.arm >= 1 && <div className="text-rose-400">{tx('腕負傷 — 照準の揺れ・リロード遅延', 'Arm wound — aim sway, slow reload')}</div>}
              {hud.wounds.arm > 0 && hud.wounds.arm < 1 && <div className="text-amber-300">{tx('腕負傷（処置済み）', 'Arm wound (treated)')}</div>}
              {hud.wounds.leg === 0 && hud.wounds.arm === 0 && <div className="text-slate-500">{tx('手足の負傷なし', 'No limb wounds')}</div>}
            </div>
          </div>
        </div>

        {/* Bleeding & Bandage Status */}
        <div className="flex items-center justify-between text-xs border-t border-slate-800/80 pt-2">
          <span className={hud.bleeding ? 'text-rose-400 font-semibold' : 'text-slate-400'}>
            {hud.bleeding ? tx('出血中 (ダッシュ不可) — [H]で止血', 'Bleeding (no sprint) — [H] to bandage') : tx('バイタル安定', 'Vitals stable')}
          </span>
          <span className="font-mono-tabular text-teal-300">{tx('包帯', 'Bandages')} ×{hud.bandages}</span>
        </div>
      </div>
      )}

      {/* Bottom Right: Weapon & Ballistics HUD */}
      {showHud && (
        <div className="absolute bottom-5 right-5 bg-[#060b14]/88 border border-sky-400/25 rounded-md p-3.5 w-72 text-right">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span className="font-mono-tabular">
              {hud.weapon.id === 'carbine' || hud.weapon.id === 'smg'
                ? `[B] ${hud.weapon.fireMode === 'auto' ? tx('フルオート', 'Full auto') : tx('セミオート', 'Semi auto')}`
                : hud.weapon.id === 'lmg'
                  ? tx('フルオート固定', 'Full auto only')
                  : tx('セミオート固定', 'Semi auto only')}
            </span>
            <span className="text-sky-300 font-medium">{hud.weapon.name}</span>
          </div>

          <div className="flex items-baseline justify-end gap-1.5 font-mono-tabular my-1">
            <span
              className={`text-3xl font-bold leading-none ${
                hud.weapon.mag <= 3 ? 'text-amber-400' : 'text-slate-100'
              }`}
            >
              {String(hud.weapon.mag).padStart(2, '0')}
            </span>
            {hud.weapon.spareMags === null ? (
              <span className="text-sm text-slate-500">/ {hud.weapon.reserve}</span>
            ) : (
              <span className="text-sm text-slate-400">× {tx('マガジン', '')}{hud.weapon.spareMags}{tx('', ' mags')}</span>
            )}
          </div>
          {hud.weapon.spareMags !== null && hud.weapon.maxMags !== null && (
            <div className="flex justify-end gap-[3px] mb-1" title={tx('予備マガジン', 'Spare magazines')}>
              {Array.from({ length: hud.weapon.maxMags }, (_, i) => (
                <span
                  key={i}
                  className={`inline-block w-[6px] h-[12px] rounded-[1px] ${
                    i < (hud.weapon.spareMags ?? 0) ? 'bg-slate-200' : 'bg-slate-700/70'
                  }`}
                />
              ))}
            </div>
          )}
          {hud.weapon.scopeZoom !== null && (
            <div className="text-[11px] font-mono-tabular text-teal-300 mb-1">
              {tx(`スコープ ${hud.weapon.scopeZoom}倍`, `Scope ${hud.weapon.scopeZoom}x`)} <span className="text-slate-500">{tx('[ホイール]', '[wheel]')}</span>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-300 border-t border-slate-800/80 pt-2">
            <span className="font-mono-tabular text-amber-300">[G] {tx('手榴弾', 'Frag')} ×{hud.fragGrenades}</span>
            <span className="font-mono-tabular text-slate-200">[T] {tx('スモーク', 'Smoke')} ×{hud.smokeGrenades}</span>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-800/80 pt-1.5 mt-1.5">
            <span>[1] {hud.primaryShortName} · [2] {tx('ピストル', 'Pistol')}</span>
            <span>[R] {tx('リロード', 'Reload')}</span>
          </div>
        </div>
      )}
    </div>
  );
});
