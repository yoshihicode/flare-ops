import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { LoaderCircle, RefreshCw, Users, Bot, Plus, LogOut, Play, Crown, ArrowLeftRight, Lock, UserX, Send } from 'lucide-react';
import { MAP_CATALOG, PRIMARY_WEAPON_CATALOG, PrimaryWeaponId } from '../game/types';
import { NET_JOIN_IN_PROGRESS_MODES, NET_MAPS, NET_MODES, type NetMapId, type NetMode, type RoomSettings, type RoomSummary, type ServerConfig } from '../net/protocol';
import { NetSession, RoomActionError, createRoom, fetchServerConfig, listRooms, type SessionView } from '../net/session';
import { isBotCheckInteractive, subscribeBotCheck } from '../net/turnstile';
import { tx } from '../i18n';

const MODE_LABEL: Record<NetMode, string> = {
  tdm: tx('チームデスマッチ', 'Team Deathmatch'),
  annihilation: tx('殲滅戦（ラウンド制）', 'Elimination (rounds)'),
  domination: tx('拠点制圧', 'Domination'),
  ctf: tx('フラッグ戦（CTF）', 'Capture the Flag'),
};
const mapName = (id: string) => MAP_CATALOG.find((m) => m.id === id)?.name ?? id;
const NAME_KEY = 'flareops.playerName';

interface Props {
  session: NetSession;
  view: SessionView;
  selectedWeapon: PrimaryWeaponId;
  onSelectWeapon: (id: PrimaryWeaponId) => void;
  onPreviewMap: (id: NetMapId) => void;
}

const panel = 'bg-[#070d17]/92 border border-slate-800 rounded-lg p-4';
const label = 'text-[11px] text-slate-400 mb-1';
const input =
  'w-full bg-[#060b14] border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-sky-500';
const btn = 'px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export const MultiplayerPanel: React.FC<Props> = ({ session, view, selectedWeapon, onSelectWeapon, onPreviewMap }) => {
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** why creating a room failed (kept apart from loadError, which every list refresh clears) */
  const [createError, setCreateError] = useState<string | null>(null);
  const needsClick = useSyncExternalStore(subscribeBotCheck, isBotCheckInteractive);
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [draft, setDraft] = useState<RoomSettings>({ name: '', map: 'harbor', mode: 'tdm', maxPlayers: 4, bots: 8 });
  const [busy, setBusy] = useState(false);
  const [createPw, setCreatePw] = useState('');
  /** room id whose password box is open, and what is typed in it */
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [joinPw, setJoinPw] = useState('');
  const [chatText, setChatText] = useState('');
  // a wrong password: reopen the box for that room
  useEffect(() => {
    if (view.phase === 'closed' && view.errorCode === 'password' && view.roomId) setPwFor(view.roomId);
  }, [view.phase, view.errorCode, view.roomId]);

  const playerName = name.trim() || 'PLAYER';
  useEffect(() => {
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      /* private mode */
    }
  }, [name]);

  const refresh = useCallback(async () => {
    try {
      const [c, r] = await Promise.all([fetchServerConfig(), listRooms()]);
      setConfig(c);
      setRooms(r);
      setLoadError(null);
      setDraft((d) => ({ ...d, maxPlayers: Math.min(d.maxPlayers, c.maxPlayersPerRoom), bots: Math.min(d.bots, c.maxBotsPerRoom) }));
    } catch {
      setLoadError(tx('マルチプレイサーバーに接続できません（npm run dev／デプロイ先で起動してください）', 'Cannot reach the multiplayer server (start it with npm run dev, or use the deployed site)'));
    }
  }, []);

  const inRoom = view.phase === 'room' || view.phase === 'connecting' || view.phase === 'playing';
  useEffect(() => {
    if (inRoom) return;
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [inRoom, refresh]);

  const create = async () => {
    setBusy(true);
    setCreateError(null);
    try {
      const r = await createRoom({ ...draft, name: draft.name.trim() || tx(`${playerName}の部屋`, `${playerName}'s room`) }, playerName, createPw);
      session.connect(r.id, playerName, createPw);
      onPreviewMap(r.settings.map);
    } catch (err) {
      setCreateError(err instanceof RoomActionError ? err.message : tx('部屋を作成できませんでした', 'Could not create the room'));
    } finally {
      setBusy(false);
    }
  };

  const join = (r: RoomSummary, pw = '') => {
    if (r.locked && !pw) {
      setPwFor(r.id);
      setJoinPw('');
      return;
    }
    setPwFor(null);
    setCreateError(null);
    session.connect(r.id, playerName, pw);
    onPreviewMap(r.map);
  };

  // ------------------------------------------------------------------ in a room (waiting)
  if (inRoom && view.settings) {
    const s = view.settings;
    const isHost = session.isHost;
    const cfg = view.config ?? config;
    const teams = [0, 1].map((t) => view.roster.filter((r) => r.team === t));
    const me = session.me;
    const humans = view.roster.length;
    const per = (() => {
      const h0 = teams[0].length;
      const h1 = teams[1].length;
      let b0 = 0;
      let b1 = 0;
      for (let k = 0; k < s.bots; k++) {
        if (h0 + b0 <= h1 + b1) b0++;
        else b1++;
      }
      return [h0 + b0, h1 + b1];
    })();
    const upd = (p: Partial<RoomSettings>) => session.updateSettings(p);
    return (
      <div className="space-y-3">
        <div className={panel}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-400">{tx('部屋', 'Room')} {view.roomId}</div>
              <h2 className="font-display text-xl font-bold text-slate-100">{s.name}</h2>
              <div className="text-xs text-slate-300 mt-0.5">
                {mapName(s.map)} · {MODE_LABEL[s.mode]} · {tx(`参加 ${humans}/${s.maxPlayers}人 · bot ${s.bots}体（${per[0]}対${per[1]}）`, `Players ${humans}/${s.maxPlayers} · ${s.bots} bots (${per[0]} vs ${per[1]})`)}
              </div>
            </div>
            <div className="flex flex-col gap-1.5 items-end">
              <button type="button" className={`${btn} bg-slate-900 border border-slate-700 text-slate-300 hover:text-white flex items-center gap-1`} onClick={() => session.close()}>
                <LogOut className="w-3.5 h-3.5" /> {tx('退出', 'Leave')}
              </button>
              {isHost && (
                <button
                  type="button"
                  className={`${btn} bg-rose-950/60 border border-rose-800 text-rose-200 hover:bg-rose-900/60`}
                  onClick={() => {
                    if (window.confirm(tx('部屋を閉じますか？（参加者全員が退出し、部屋一覧からも消えます）', 'Close the room? (Everyone leaves and it disappears from the room list.)'))) session.closeRoom();
                  }}
                >
                  {tx('部屋を閉じる', 'Close room')}
                </button>
              )}
            </div>
          </div>
          {view.notice && <div className="mt-2 text-xs text-amber-300">{view.notice}</div>}
          {view.error && <div className="mt-2 text-xs text-rose-300">{view.error}</div>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {teams.map((list, t) => (
            <div key={t} className={`${panel} ${t === me?.team ? 'border-sky-500/50' : ''}`}>
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-semibold ${t === 0 ? 'text-sky-300' : 'text-amber-300'}`}>{tx('チーム', 'Team ')}{t === 0 ? 'A' : 'B'}</span>
                <span className="text-[11px] text-slate-400">{tx(`人 ${list.length} ＋ bot ${per[t] - list.length}`, `${list.length} players + ${per[t] - list.length} bots`)}</span>
              </div>
              <ul className="space-y-1">
                {list.map((r) => (
                  <li key={r.cid} className="text-sm text-slate-200 flex items-center gap-1.5">
                    {r.host && <Crown className="w-3.5 h-3.5 text-amber-300" />}
                    <span className={r.cid === view.you ? 'text-sky-200 font-semibold' : ''}>{r.name}</span>
                    {r.cid === view.you && <span className="text-[10px] text-slate-500">{tx('（あなた）', '(you)')}</span>}
                    {isHost && r.cid !== view.you && (
                      <button
                        type="button"
                        title={tx('この部屋から退出させる（再入室不可）', 'Remove from the room (cannot rejoin)')}
                        className="ml-auto text-slate-500 hover:text-rose-300 cursor-pointer"
                        onClick={() => {
                          if (window.confirm(tx(`${r.name} を部屋から退出させますか？（この部屋には戻れなくなります）`, `Remove ${r.name} from the room? (They won't be able to come back.)`))) session.kick(r.cid);
                        }}
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {me && me.team !== t && view.status === 'waiting' && (
                <button type="button" className={`${btn} mt-2 bg-slate-800 text-slate-200 hover:bg-slate-700 flex items-center gap-1`} onClick={() => session.setTeam(t as 0 | 1)}>
                  <ArrowLeftRight className="w-3.5 h-3.5" /> {tx('このチームへ移動', 'Move to this team')}
                </button>
              )}
            </div>
          ))}
        </div>

        <div className={panel}>
          <div className="text-xs font-semibold text-slate-300 mb-2">{tx('部屋の設定', 'Room settings')} {isHost ? '' : tx('（ホストのみ変更可）', '(host only)')}</div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className={label}>{tx('マップ', 'Map')}</div>
              <select className={input} disabled={!isHost} value={s.map} onChange={(e) => { upd({ map: e.target.value as NetMapId }); onPreviewMap(e.target.value as NetMapId); }}>
                {NET_MAPS.map((m) => (
                  <option key={m} value={m}>{mapName(m)}</option>
                ))}
              </select>
            </div>
            <div>
              <div className={label}>{tx('モード', 'Mode')}</div>
              <select className={input} disabled={!isHost} value={s.mode} onChange={(e) => upd({ mode: e.target.value as NetMode })}>
                {NET_MODES.map((m) => (
                  <option key={m} value={m}>{MODE_LABEL[m]}</option>
                ))}
              </select>
            </div>
            <div>
              <div className={label}>{tx(`最大参加人数（人間）：${s.maxPlayers}人`, `Max players (humans): ${s.maxPlayers}`)}</div>
              <input type="range" className="w-full accent-sky-400" disabled={!isHost} min={Math.max(2, humans)} max={cfg?.maxPlayersPerRoom ?? 8} value={s.maxPlayers} onChange={(e) => upd({ maxPlayers: Number(e.target.value) })} />
            </div>
            <div>
              <div className={label}>{tx(`bot の数（両チーム合計）：${s.bots}体`, `Bots (both teams): ${s.bots}`)}</div>
              <input type="range" className="w-full accent-sky-400" disabled={!isHost} min={0} max={cfg?.maxBotsPerRoom ?? 20} value={s.bots} onChange={(e) => upd({ bots: Number(e.target.value) })} />
            </div>
          </div>
        </div>

        <div className={panel}>
          <div className="text-xs font-semibold text-slate-300 mb-2">{tx('チャット', 'Chat')}</div>
          <div className="h-28 overflow-y-auto bg-[#060b14] border border-slate-800 rounded p-2 text-xs space-y-0.5 flex flex-col-reverse">
            <div>
              {view.chat.length === 0 && <div className="text-slate-600">{tx('まだ発言はありません', 'No messages yet')}</div>}
              {view.chat.map((c, i) => (
                <div key={i} className="break-words">
                  <span className={c.mine ? 'text-sky-300' : 'text-amber-200'}>{c.name}</span>
                  <span className="text-slate-500">：</span>
                  <span className="text-slate-200">{c.text}</span>
                </div>
              ))}
            </div>
          </div>
          <form
            className="flex gap-2 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              session.chat(chatText);
              setChatText('');
            }}
          >
            <input className={input} maxLength={120} placeholder={tx('メッセージ（Enterで送信）', 'Message (Enter to send)')} value={chatText} onChange={(e) => setChatText(e.target.value)} />
            <button type="submit" className={`${btn} bg-slate-800 text-slate-200 hover:bg-slate-700 flex items-center gap-1`}>
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        <div className={panel}>
          <div className={label}>{tx('使用武器（自分）', 'Your weapon')}</div>
          <div className="grid grid-cols-5 gap-1">
            {PRIMARY_WEAPON_CATALOG.map((w) => (
              <button key={w.id} type="button" onClick={() => onSelectWeapon(w.id)} className={`${btn} ${w.id === selectedWeapon ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700'}`}>
                {w.shortName}
              </button>
            ))}
          </div>
        </div>

        {isHost ? (
          <button type="button" className={`${btn} w-full py-2.5 text-sm bg-sky-400 text-slate-950 hover:bg-sky-300 flex items-center justify-center gap-2`} disabled={view.phase !== 'room' || view.status !== 'waiting'} onClick={() => session.start()}>
            <Play className="w-4 h-4" /> {tx('試合開始', 'Start match')}
          </button>
        ) : (
          <div className="text-center text-xs text-slate-400 py-2">{tx('ホストが試合を開始するのを待っています…', 'Waiting for the host to start the match…')}</div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ lobby
  const connecting = view.phase === 'connecting';
  const waiting = busy || connecting;
  return (
    <div className="space-y-3">
      <div className={panel}>
        <div className={label}>{tx('プレイヤー名', 'Player name')}</div>
        <input className={input} maxLength={16} placeholder="PLAYER" value={name} onChange={(e) => setName(e.target.value)} />
        {loadError && <div className="mt-2 text-xs text-rose-300">{loadError}</div>}
        {createError && <div role="alert" className="mt-2 text-xs text-rose-300">{createError}</div>}
        {!waiting && view.error && <div role="alert" className="mt-2 text-xs text-rose-300">{view.error}</div>}
        {!waiting && view.notice && <div className="mt-2 text-xs text-amber-300">{view.notice}</div>}
        {waiting && (
          <div role="status" className="mt-2 flex items-center gap-2 text-xs text-sky-300">
            <LoaderCircle className="w-4 h-4 animate-spin shrink-0" />
            <span className="flex-1">
              {needsClick
                ? tx('画面右下に表示された確認を完了してください', 'Complete the check shown at the bottom right of the screen')
                : connecting
                  ? tx('部屋に接続中…', 'Connecting to the room…')
                  : tx('部屋を作成中…', 'Creating the room…')}
            </span>
            {connecting && (
              <button type="button" className={`${btn} bg-slate-800 text-slate-300`} onClick={() => session.close()}>{tx('やめる', 'Cancel')}</button>
            )}
          </div>
        )}
      </div>

      <div className={panel}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-teal-400" /> {tx('部屋一覧', 'Rooms')}</span>
          <button type="button" className={`${btn} bg-slate-900 border border-slate-700 text-slate-300 flex items-center gap-1`} onClick={refresh}>
            <RefreshCw className="w-3.5 h-3.5" /> {tx('更新', 'Refresh')}
          </button>
        </div>
        {rooms.filter((r) => r.players > 0).length === 0 ? (
          <div className="text-xs text-slate-500 py-3 text-center">{tx('部屋がありません。下から作成してください。', 'No rooms yet. Create one below.')}</div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {rooms.filter((r) => r.players > 0).map((r) => {
              const full = r.players >= r.maxPlayers;
              const playing = r.status === 'playing';
              const canJoinLate = playing && NET_JOIN_IN_PROGRESS_MODES.includes(r.mode);
              return (
                <li key={r.id} className="py-2">
                  <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-slate-100 font-semibold truncate flex items-center gap-1.5">
                      {r.locked && <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                      {r.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {mapName(r.map)} · {MODE_LABEL[r.mode]} · {tx('ホスト', 'Host')} {r.hostName}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-300 text-right shrink-0">
                    <div className="flex items-center gap-1 justify-end"><Users className="w-3 h-3" /> {r.players}/{r.maxPlayers}</div>
                    <div className="flex items-center gap-1 justify-end text-slate-500"><Bot className="w-3 h-3" /> {r.bots}</div>
                  </div>
                  <button type="button" className={`${btn} bg-sky-500 text-slate-950 hover:bg-sky-400 w-16`} disabled={full || (playing && !canJoinLate) || waiting} onClick={() => join(r)}>
                    {full ? tx('満員', 'Full') : playing ? (canJoinLate ? tx('途中参加', 'Join in progress') : tx('試合中', 'In match')) : tx('参加', 'Join')}
                  </button>
                  </div>
                  {pwFor === r.id && (
                    <form
                      className="flex gap-2 mt-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        join(r, joinPw);
                      }}
                    >
                      <input className={input} type="password" maxLength={32} autoFocus placeholder={tx('部屋のパスワード', 'Room password')} value={joinPw} onChange={(e) => setJoinPw(e.target.value)} />
                      <button type="submit" className={`${btn} bg-sky-500 text-slate-950`} disabled={!joinPw || waiting}>{tx('入室', 'Enter')}</button>
                      <button type="button" className={`${btn} bg-slate-800 text-slate-300`} onClick={() => setPwFor(null)}>{tx('やめる', 'Cancel')}</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className={panel}>
        <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5"><Plus className="w-3.5 h-3.5 text-teal-400" /> {tx('部屋を作成', 'Create a room')}</div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <div className={label}>{tx('部屋の名前', 'Room name')}</div>
            <input className={input} maxLength={24} placeholder={tx(`${playerName}の部屋`, `${playerName}'s room`)} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <div className="col-span-2">
            <div className={label}>{tx('パスワード（任意・空欄なら誰でも参加可）', 'Password (optional; empty = anyone can join)')}</div>
            <input className={input} type="password" maxLength={32} placeholder={tx('なし', 'None')} value={createPw} onChange={(e) => setCreatePw(e.target.value)} />
          </div>
          <div>
            <div className={label}>{tx('マップ', 'Map')}</div>
            <select className={input} value={draft.map} onChange={(e) => { setDraft({ ...draft, map: e.target.value as NetMapId }); onPreviewMap(e.target.value as NetMapId); }}>
              {NET_MAPS.map((m) => (
                <option key={m} value={m}>{mapName(m)}</option>
              ))}
            </select>
          </div>
          <div>
            <div className={label}>{tx('モード', 'Mode')}</div>
            <select className={input} value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as NetMode })}>
              {NET_MODES.map((m) => (
                <option key={m} value={m}>{MODE_LABEL[m]}</option>
              ))}
            </select>
          </div>
          <div>
            <div className={label}>{tx(`最大参加人数（人間）：${draft.maxPlayers}人`, `Max players (humans): ${draft.maxPlayers}`)}</div>
            <input type="range" className="w-full accent-sky-400" min={2} max={config?.maxPlayersPerRoom ?? 8} value={draft.maxPlayers} onChange={(e) => setDraft({ ...draft, maxPlayers: Number(e.target.value) })} />
          </div>
          <div>
            <div className={label}>{tx(`bot の数（両チーム合計）：${draft.bots}体`, `Bots (both teams): ${draft.bots}`)}</div>
            <input type="range" className="w-full accent-sky-400" min={0} max={config?.maxBotsPerRoom ?? 20} value={draft.bots} onChange={(e) => setDraft({ ...draft, bots: Number(e.target.value) })} />
          </div>
        </div>
        <button type="button" className={`${btn} mt-3 w-full py-2 text-sm bg-teal-400 text-slate-950 hover:bg-teal-300`} disabled={waiting || !config} onClick={create}>
          {tx('作成して入室', 'Create and enter')}
        </button>
        {config && (
          <div className="mt-2 text-[10px] text-slate-500">{tx(`サーバー上限：1部屋 ${config.maxPlayersPerRoom}人・bot ${config.maxBotsPerRoom}体（cloudflare.config.ts で変更）`, `Server limits: ${config.maxPlayersPerRoom} players and ${config.maxBotsPerRoom} bots per room (set in cloudflare.config.ts)`)}</div>
        )}
      </div>
    </div>
  );
};
