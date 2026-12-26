import { useEffect } from 'react';
import { boards, loadBoard, loadStatus, status, type BoardKind, type Row, type State } from './api.ts';
import { CONFIG, GAME_SERVER, SERVER } from './config.ts';
import { Avatar } from './avatars.tsx';
import { Loading } from './parts.tsx';
import { useStore } from './store.ts';

const number = (n: number) => n.toLocaleString(document.documentElement.lang || 'en');
/** Fetches what the community sections show, once. The same stores serve every page. */
export function useCommunity() {
  useEffect(() => { void loadStatus(); void loadBoard('players'); void loadBoard('teams'); void loadBoard('tournaments'); }, []);
  return { status: useStore(status), boards: useStore(boards) };
}
const KINDS: [BoardKind, string, string][] = [['players', 'Ranked players', 'Rating'], ['teams', 'Teams', 'Rating'], ['tournaments', 'Tournament points', 'Points']];
function Rows({ kind, s }: { kind: BoardKind; s: State<Row[]> }) {
  if (s.state === 'loading' || s.state === 'off') return <Loading>Loading the ranking…</Loading>;
  if (s.state === 'failed') return <p className="empty">The online server cannot be reached right now. The game itself still works offline.</p>;
  if (s.state === 'none' || !s.value.length) return <p className="empty">Nobody is on this list yet. The first players with rated results will be shown here.</p>;
  return <ol>{s.value.slice(0, 5).map((r, i) => <li key={r.id} className={kind === 'teams' ? 'team' : undefined}><span className="rank">{i + 1}</span>
    {kind === 'teams' ? <span className="team-tag" aria-hidden="true">{r.tag ?? ''}</span> : <Avatar id={r.avatar ?? 'fox'} frame={r.frame ?? 'plain'} size={32} />}
    <span className="who" title={`${r.name ?? ''}${r.country ? ` (${r.country})` : ''}`}>{kind === 'teams' ? `${r.name ?? ''} [${r.tag ?? ''}]` : r.name}</span><span className="val">{number(r.value)}</span></li>)}</ol>;
}
/** The three rankings of the online server, as they stand. Nothing here is made up: when the server cannot answer, it says so. */
export function Boards({ link = true }: { link?: boolean }) {
  const c = useCommunity(), own = !SERVER || (!CONFIG.server && !GAME_SERVER && !__SERVED__);
  if (own) return <div data-testid="boards-none"><p className="empty" style={{ color: 'var(--sub)' }}>This copy of the website is not connected to an online server, so there are no live figures or rankings to show here. The rankings exist in the game and are shown on this page as soon as a server is connected.</p><div className="boards" style={{ marginTop: '1rem' }}>{KINDS.map(([kind, title, unit]) => <section key={kind} className="board"><h3>{title}</h3><p className="tiny sub" style={{ marginTop: '-0.4rem' }}>{unit}, all time</p><p className="empty">Not connected</p></section>)}</div></div>;
  return (
    <div className="boards">
      {KINDS.map(([kind, title, unit]) => <section key={kind} className="board" aria-label={title}><h3>{title}</h3><p className="tiny sub" style={{ marginTop: '-0.4rem' }}>{unit}, all time</p><Rows kind={kind} s={c.boards[kind]} /></section>)}
      {link && <p className="small sub boards-note">The first five of each ranking, as the online server holds them. The game shows up to a hundred, by week, month and region.</p>}
    </div>
  );
}
/** How the online service is doing at this moment, in one line. */
export function Live() {
  const s = useStore(status);
  useEffect(() => { void loadStatus(); }, []);
  if (s.state === 'none' || (!CONFIG.server && !GAME_SERVER && !__SERVED__)) return <span className="livestat"><span className="dot off" aria-hidden="true" />This copy of the website is not connected to an online server. Offline play works without it.</span>;
  if (s.state === 'off' || s.state === 'loading') return <span className="livestat"><span className="dot wait" aria-hidden="true" />Asking the online server…</span>;
  if (s.state !== 'ok') return <span className="livestat"><span className="dot off" aria-hidden="true" />The online server cannot be reached right now. Offline play works without it.</span>;
  const v = s.value;
  return <span className="livestat"><span className="dot" aria-hidden="true" />{v.live > 0 ? `${number(v.live)} ${v.live === 1 ? 'match is' : 'matches are'} being played online right now` : v.online > 0 ? `${number(v.online)} ${v.online === 1 ? 'player is' : 'players are'} online right now` : 'The online server is up. Nobody is online right now.'}</span>;
}
