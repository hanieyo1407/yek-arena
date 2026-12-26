import { useEffect } from 'react';
import { loadReleases, releases } from '../lib/api.ts';
import { FILE_REF, plain, readChangelog } from '../lib/changelog.ts';
import { CHANGELOG, CONFIG, RELEASES_URL, REPO_URL, VERSION } from '../lib/config.ts';
import { Icon } from '../lib/icons.tsx';
import { hasMarks, inline, Markdown } from '../lib/markdown.tsx';
import { Go, Loading, Note, PageHead, SectionHead } from '../lib/parts.tsx';
import { BUILDS, compareVersions, dateText, isTrial, newest, numbers, PLATFORMS, sizeText, viewRelease, type ReleaseView } from '../lib/releases.ts';
import { useStore } from '../lib/store.ts';
import { Rise } from '../lib/motion.tsx';

/** The systems a release has files for, in words. */
const platformsOf = (v: ReleaseView) => PLATFORMS.filter((p) => v.files.some((f) => BUILDS[f.target].platform === p.id)).map((p) => p.name);
function Files({ v }: { v: ReleaseView }) {
  return <div className="row">{v.files.map((f) => <a key={f.file} className="tag" href={f.url} rel="noopener" download title={`${f.file}, ${sizeText(f.size)}`}><Icon name="download" size={14} />{PLATFORMS.find((p) => p.id === BUILDS[f.target].platform)?.name} {BUILDS[f.target].arch.split(' (')[0]} · .{f.format}</a>)}
    {v.sums && <a className="tag line" href={v.sums.url} rel="noopener">SHA256SUMS.txt</a>}</div>;
}
function Published({ list }: { list: ReleaseView[] }) {
  const latest = newest(list.map((v) => v.release)), top = list.find((v) => v.release === latest) ?? list[0]!;
  const trial = isTrial(top.release.version), others = list.filter((v) => v !== top);
  return (
    <>
      <section className="section tight"><div className="wrap"><Rise className="release latest" data-testid="latest-release">
        <div className="release-head"><span className="tag lime">{trial ? 'Newest published version' : 'Latest version'}</span><h3>YEK! Arena {top.release.version}</h3>{trial && <span className="tag white">Trial version</span>}<span className="date">{top.release.date ? `Released ${dateText(top.release.date)}` : 'No date given'}</span></div>
        {trial && <Note tone="warn" icon="info"><b>This is a trial version</b>, published to be tried before the next finished release.</Note>}
        <p className="sub">{top.files.length ? `For ${platformsOf(top).join(', ')}.` : 'This release has no files to download.'} {top.complete ? 'Every system and processor the project builds for is in it.' : top.files.length ? 'Some systems and processors are not in it; the notes below say which.' : ''}</p>
        {top.files.length > 0 && <Files v={top} />}
        {top.release.body ? <Markdown text={top.release.body} base={REPO_URL} skip={['downloads']} /> : <p className="sub">No notes were written for this release.</p>}
        <div className="row"><Go href="/downloads" tone="go" icon="download">Downloads for every system</Go><a className="text-link" href={top.release.url} rel="noopener noreferrer">Open this release on GitHub</a></div>
      </Rise></div></section>
      <section className="section deep" aria-labelledby="history-title"><div className="wrap">
        <SectionHead eyebrow="Release history" title={<>Every published version.</>} lead="Newest first, as GitHub holds them. Nothing on this page is written by hand." id="history-title" />
        <div className="stack" style={{ gap: '1rem' }}>{others.length === 0 && <p className="sub">There is no earlier release.</p>}{others.map((v, i) => <Rise key={v.release.tag} as="article" className="release" aria-label={`Version ${v.release.version}`} delay={(i % 2) * 80}>
          <div className="release-head"><h3>{v.release.version}</h3>{isTrial(v.release.version) && <span className="tag white">Trial version</span>}<span className="date">{v.release.date ? dateText(v.release.date) : 'No date given'}</span><span className="date">{v.files.length} {v.files.length === 1 ? 'file' : 'files'}</span></div>
          {v.files.length > 0 && <Files v={v} />}
          {v.release.body && <details className="plain-details"><summary>What changed in {v.release.version}</summary><div><Markdown text={v.release.body} base={REPO_URL} skip={['downloads']} /></div></details>}
          <a className="text-link" href={v.release.url} rel="noopener noreferrer">Version {v.release.version} on GitHub</a>
        </Rise>)}</div>
        {RELEASES_URL && <p style={{ marginTop: '1.25rem' }}><a className="btn btn-line" href={RELEASES_URL} rel="noopener noreferrer">All releases on GitHub</a></p>}
      </div></section>
    </>
  );
}
/** The changelog of the source code: what each version changed, whether or not it has been published yet. */
function Changelog({ lead }: { lead: string }) {
  const log = readChangelog(CHANGELOG);
  return (
    <section className="section tight" aria-labelledby="changelog-title"><div className="wrap">
      <SectionHead eyebrow="Changelog" title={<>What the source code says.</>} lead={lead} id="changelog-title" />
      <div className="stack" style={{ gap: '1rem' }}>{log.map((c, i) => <Rise key={c.version} as="article" className="release" aria-label={`Version ${c.version}`} delay={(i % 2) * 80}>
        <div className="release-head"><h3>{c.version}</h3>{c.trial && <span className="tag white">Trial version</span>}<span className="date">{c.date ? dateText(c.date) : 'No date given'}</span><span className="date">Browser edition</span></div>
        {c.intro && <p className="sub">{hasMarks(c.intro) ? inline(c.intro, REPO_URL ? `${REPO_URL}/blob/HEAD/` : '') : plain(c.intro)}</p>}
        {c.groups.map((g, i) => <div key={i} className="stack" style={{ gap: '0.5rem' }}>{g.title && <h4 className="wide" style={{ fontSize: '1.1rem' }}>{g.title}</h4>}<ul className="plain-list">{g.items.map((x, n) => <li key={n}>{hasMarks(x) ? inline(x.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, text: string, href: string) => (FILE_REF.test(href) ? `[\${text}](${REPO_URL ? `${REPO_URL}/blob/HEAD/${href}` : `https://invalid.invalid/`})` : all)), REPO_URL ? `${REPO_URL}/blob/HEAD/` : '') : plain(x)}</li>)}</ul></div>)}
      </Rise>)}</div>
      {REPO_URL ? <p style={{ marginTop: '1.25rem' }}><a className="text-link" href={`${REPO_URL}/blob/HEAD/CHANGELOG.md`} rel="noopener noreferrer">CHANGELOG.md in the source code</a></p> : <p className="small sub" style={{ marginTop: '1.25rem' }}>This is the changelog that was built into the website. The address of the source code has not been set here.</p>}
    </div></section>
  );
}
export function Releases() {
  const s = useStore(releases);
  useEffect(() => { void loadReleases(); }, []);
  const list = s.state === 'ok' ? s.value.filter((r) => numbers(r.version)).sort((a, b) => compareVersions(a.version, b.version)) : [];
  return (
    <>
      <PageHead eyebrow="Releases and changelog" title="What is new in the arena" lead="The latest version of YEK! Arena, when it came out, what changed in it, and which systems it is for.">
        {list.length > 0 && <div className="row"><span className="tag lime">Latest: {newest(list)?.version}</span>{RELEASES_URL && <a className="text-link" href={RELEASES_URL} rel="noopener noreferrer">All releases on GitHub</a>}{REPO_URL && <a className="text-link" href={REPO_URL} rel="noopener noreferrer">Source code on GitHub</a>}</div>}
      </PageHead>
      {s.state === 'off' || s.state === 'loading' ? <section className="section tight"><div className="wrap"><Loading>Asking GitHub for the published releases…</Loading></div></section>
        : list.length > 0 ? <Published list={list.map(viewRelease)} />
          : <section className="section tight"><div className="wrap"><Rise className="dl-main" style={{ maxWidth: '62rem' }} data-testid="no-release">
            <div className="dl-head"><Icon name="file" size={34} /><h3>{s.state === 'failed' ? 'The releases could not be read' : 'No release has been published yet'}</h3></div>
            <Note tone="warn" icon="info">{s.state === 'failed' ? <><b>GitHub did not answer</b> ({s.why.toLowerCase()}). Try again in a moment. What follows is the changelog from the source code of this copy of the website.</> : !CONFIG.repository ? <><b>This copy of the website has not been told where the project is published</b>, so it cannot read any releases. Nothing is shown here that could not be read from the real source.</> : <><b>There is no published release of YEK! Arena to show yet.</b> Versions and release dates appear on this page by themselves, read from GitHub, as soon as the first release is published. Until then, here is the changelog written in the source code.</>}</Note>
            <p className="sub">The version of the game in this website is <b style={{ color: '#fff' }}>{VERSION}</b>.</p>
            <div className="row"><Go href="/downloads" tone="line" icon="download">What is available for each system</Go>{RELEASES_URL && <a className="text-link" href={RELEASES_URL} rel="noopener noreferrer">Releases on GitHub</a>}</div>
          </Rise></div></section>}
      <Changelog lead={list.length ? 'The same history as written in the source code, including work that has not been published as a release.' : 'Every change, as written by the people who made it. This is taken from the source code, not from a release.'} />
      <section className="section deep" aria-labelledby="auto-title"><div className="wrap"><div className="split" style={{ alignItems: 'start' }}>
        <Rise className="stack"><SectionHead eyebrow="How this page stays current" title={<>Updated by the release itself.</>} id="auto-title" />
          <p className="sub">A version of YEK! Arena is published by pushing a version tag to the source repository. A workflow then tests the project, builds every package on its own system, starts each one to see that it runs, checks what is inside it and puts the files on a release page with notes and checksums.</p>
          <p className="sub">This website asks GitHub for those releases each time somebody opens the downloads or the releases page. When a new version is published it appears here by itself, with its files, sizes and notes. No version number on this website is typed in by hand.</p></Rise>
        <Rise className="stack" delay={90}><div className="card-box stack"><h3>What a release contains</h3><ul className="plain-list"><li>One file per system and processor that was built and passed its checks.</li><li><code>SHA256SUMS.txt</code>, to verify every download.</li><li>Notes that say what is new, and name every build that is missing and why.</li><li>Installers without a lasting signing key are built but not offered to players.</li></ul></div>
          {CONFIG.repository && <div className="card-box stack"><h3>Source code</h3><p>The game, this website and the tools that build the packages are in one repository.</p><div className="row"><a className="btn btn-line btn-small" href={REPO_URL} rel="noopener noreferrer">Open the repository</a></div></div>}</Rise>
      </div></div></section>
    </>
  );
}
export default Releases;
