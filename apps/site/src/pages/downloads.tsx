import { useEffect, useState, type ReactNode } from 'react';
import { loadReleases, releases, type State } from '../lib/api.ts';
import type { Release } from '../lib/releases.ts';
import { CONFIG, DOCS, RELEASES_URL } from '../lib/config.ts';
import { Icon } from '../lib/icons.tsx';
import { Facts, Go, Loading, Note, PageHead, PlayGo, PlayLink, SectionHead } from '../lib/parts.tsx';
import { BUILDS, dateText, FORMAT_NAME, FORMAT_USE, guessDevice, mainFile, newest, PLATFORMS, recommend, sizeText, viewRelease, withheld, type Arch, type File, type Format, type OS, type Platform, type ReleaseView, type TargetId } from '../lib/releases.ts';
import { useStore } from '../lib/store.ts';
import { Rise } from '../lib/motion.tsx';

const ID: Record<Platform, OS> = { windows: 'windows', macos: 'macos', linux: 'linux', android: 'android', ios: 'ios' };
const systems = PLATFORMS.filter((p) => p.id !== 'ios');
/** The systems the release tools make files for, with the processors and the file formats of each, as `scripts/release/targets.ts` lists them. */
const SET_UP = ([['Windows', ['x64 — Intel or AMD', 'ARM64'], ['.exe', '.msi']], ['Linux', ['x86_64 — Intel or AMD', '64-bit ARM (aarch64)'], ['.AppImage', '.deb', '.rpm']], ['macOS', ['Apple silicon', 'Intel', 'one file for both'], ['.dmg']], ['Android', ['arm64-v8a, armeabi-v7a and x86_64 in one file'], ['.apk', '.aab']]] as [string, string[], string[]][]);
/** The two questions at the top of the page: which system, which processor. */
function Bar({ os, arch, setOs, setArch, view }: { os: OS; arch: Arch; setOs(os: OS): void; setArch(a: Arch): void; view: ReleaseView | null }) {
  const mine = view ? (Object.keys(BUILDS) as TargetId[]).filter((t) => BUILDS[t].platform === os && view.files.some((f) => f.target === t)) : [];
  const archs: [Arch, string][] = os === 'windows' ? [['x64', 'x64 — Intel or AMD'], ['arm64', 'ARM64']] : os === 'linux' ? [['x64', 'x86_64 — Intel or AMD'], ['arm64', 'ARM64 (aarch64)']] : os === 'macos' ? [['arm64', 'Apple silicon'], ['x64', 'Intel']] : [];
  // A processor stays selectable when the release holds a build for it, and on a Mac, where one file may serve both.
  const has = (a: Arch) => !view || os === 'macos' || mine.some((t) => (BUILDS[t].arch.startsWith('ARM64') || BUILDS[t].arch.includes('aarch64') ? 'arm64' : 'x64') === a);
  return (
    <div>
      <span className="sr-only" id="dl-os">Your operating system</span>
      <div className="os-grid" role="group" aria-labelledby="dl-os">
        {[...systems, PLATFORMS.find((p) => p.id === 'ios')!].map((p) => <button key={p.id} type="button" className="os-card" aria-pressed={os === ID[p.id]} data-testid={`os-${p.id}`} onClick={() => setOs(ID[p.id])}><Icon name={p.id} size={30} /><b>{p.name}</b><span>{p.id === 'ios' ? 'App Store' : p.id === 'android' ? 'One APK for every processor' : p.id === 'macos' ? 'Apple silicon and Intel' : p.id === 'linux' ? 'DEB, RPM, AppImage' : 'x64 and ARM64'}</span></button>)}
      </div>
      {archs.length > 0 && <div className="seg" style={{ marginTop: '1rem' }}><span id="dl-arch">Processor</span><div className="opts" role="group" aria-labelledby="dl-arch">
        {archs.map(([a, label]) => <button key={a} type="button" aria-pressed={arch === a} aria-disabled={!has(a) || undefined} data-testid={`arch-${a}`} onClick={() => setArch(a)}>{label}</button>)}
        {os === 'macos' && <button type="button" aria-pressed={arch === 'unknown'} onClick={() => setArch('unknown')}>Not sure / any Mac</button>}
      </div></div>}
    </div>
  );
}
const SEAL: Record<string, string> = { none: 'Not signed: the system shows a warning on the first start', adhoc: 'Sealed without a developer name: macOS blocks the first start until you allow it', signed: 'Signed', notarized: 'Signed and notarised by Apple' };
function FileRow({ f }: { f: File }) {
  return <li className="dl-file"><div><b>{FORMAT_NAME[f.format]}</b><span className="file-name">{f.file}</span><span className="use">{FORMAT_USE[f.format]}{f.glibc ? ` Needs glibc ${f.glibc} or newer.` : ''}</span></div><span className="size">{sizeText(f.size)}</span>
    <a className="btn btn-white btn-small" href={f.url} rel="noopener" download data-testid="file-link"><Icon name="download" size={18} />Download</a></li>;
}
function install(f: File): ReactNode {
  switch (f.format) {
    case 'exe': return <><p><b>Run the installer.</b> If Windows says it protected your PC, choose <b>More info</b>, then <b>Run anyway</b>. The app starts by itself when it is done.</p>{f.signature === 'none' && <p className="sub small">This installer is not signed yet. Windows 11 with Smart App Control switched on blocks unsigned apps entirely; in that case play in the browser or wait for a signed build.</p>}</>;
    case 'msi': return <p><b>Run it as an administrator</b>, or deploy it through your software distribution. It installs for every user of the machine.</p>;
    case 'AppImage': return <><p><b>Make it runnable and start it.</b> In a terminal, in the folder you downloaded it to:</p><pre><code>chmod +x {f.file}{'\n'}./{f.file}</code></pre><p className="sub small">Nothing is installed, and the file can be deleted to remove the app. On systems without FUSE, start it with <code>APPIMAGE_EXTRACT_AND_RUN=1</code> in front.</p></>;
    case 'deb': return <><p><b>Install it with the package manager.</b> Open the file with the software installer of your system, or in a terminal:</p><pre><code>sudo apt install ./{f.file}</code></pre><p className="sub small">Needs glibc {f.glibc ?? '2.35'} or newer. Remove it with <code>sudo apt remove yek-arena</code>.</p></>;
    case 'rpm': return <><p><b>Install it with the package manager.</b> Open the file with the software centre of your system, or in a terminal:</p><pre><code>sudo dnf install ./{f.file}</code></pre><p className="sub small">Needs glibc {f.glibc ?? '2.35'} or newer. Remove it with <code>sudo dnf remove yek-arena</code>.</p></>;
    case 'dmg': return <><p><b>Open the disk image and drag YEK! Arena into Applications.</b></p>{f.signature !== 'notarized' && f.signature !== 'signed' && <p>If macOS says the app cannot be opened, try once, then choose <b>Open Anyway</b> in System Settings, Privacy &amp; Security.</p>}{f.signature === 'adhoc' && <p className="sub small">This build is not signed by a known developer. On a Mac with Apple silicon it is sealed without a name, which macOS allows after that confirmation.</p>}</>;
    case 'apk': return <><p><b>Open the file on the phone.</b> Android asks whether the browser may install apps from unknown sources: allow it for this one installation, then press Install.</p><p className="sub small">Needs Android 7 or newer. The same file runs on phones with arm64-v8a, armeabi-v7a and x86_64 processors.</p></>;
    case 'aab': return <p>This file is for publishing on Google Play. It cannot be installed on a phone directly.</p>;
  }
}
/** What the page shows for one system and processor. */
function Panel({ os, arch, s }: { os: OS; arch: Arch; s: State<Release[]> }) {
  const platform = PLATFORMS.find((p) => p.id === (os as Platform))!;
  if (os === 'ios') {
    return (
      <div className="dl-main" id="dl-panel" aria-live="polite">
        <div className="dl-head"><Icon name="ios" size={36} /><h2 className="dl-title">iPhone and iPad</h2><div className="tags"><span className="tag line">App Store</span></div></div>
        <p className="sub">{platform.lead}</p>
        <div className="dl-cta">
          {CONFIG.stores.appStore ? <a className="btn btn-go btn-big" href={CONFIG.stores.appStore} rel="noopener noreferrer">Open the App Store page</a> : <span className="btn btn-line btn-big" aria-disabled="true" role="link" data-testid="ios-unavailable">App Store link not available yet</span>}
          <PlayGo tone="line">Play in the browser on this device</PlayGo>
        </div>
        <Note><b>There is no file to download for iPhone and iPad.</b> Apple only distributes apps through its own store and TestFlight, and the project has not named an App Store page yet. Until then, the game runs in Safari from this website.</Note>
        <ul className="plain-list"><li>Needs iOS 15 or newer.</li><li>The iPhone and iPad app can host and join local network games, which a browser cannot.</li><li>Online accounts made in the browser work in the app when both use the same online server.</li></ul>
      </div>
    );
  }
  if (s.state === 'off' || s.state === 'loading') return <div className="dl-main" id="dl-panel" aria-live="polite"><Loading>Asking for the published releases…</Loading></div>;
  const latest = s.state === 'ok' ? newest(s.value) : null, view = latest ? viewRelease(latest) : null, files = view?.files ?? [];
  const ids = (Object.keys(BUILDS) as TargetId[]).filter((t) => BUILDS[t].platform === os);
  const found = recommend(files, os, arch), chosen = found && ids.includes(found) ? found : null, have = chosen ? files.filter((f) => f.target === chosen) : [], main = chosen ? mainFile(files, chosen) : null;
  const others = files.filter((f) => ids.includes(f.target) && f.target !== chosen), wanted = (Object.keys(BUILDS) as TargetId[]).filter((t) => BUILDS[t].platform === os && (os !== 'macos' || t === 'macos-universal' || (arch === 'arm64' ? t === 'macos-arm64' : t === 'macos-x64')));
  const missing = wanted.filter((t) => !files.some((f) => f.target === t));
  const offer = main && chosen ? { main, chosen } : null;
  const facts: [ReactNode, ReactNode][] = offer ? [['Build', BUILDS[offer.chosen].arch], ['Main file', `${offer.main.file} · ${sizeText(offer.main.size)}`], ...(['deb', 'rpm', 'AppImage'].includes(offer.main.format) ? [['Needs', `glibc ${offer.main.glibc ?? '2.35'} or newer`] as [ReactNode, ReactNode]] : []), ['Signature', SEAL[offer.main.signature] ?? SEAL.none!]] : [];
  return (
    <div className="dl-main" id="dl-panel" aria-live="polite">
      <div className="dl-head"><Icon name={os} size={36} /><h2 className="dl-title">{platform.name}</h2><div className="tags">{view ? <><span className="tag lime">Version {view.release.version}</span>{view.release.date && <span className="tag">{dateText(view.release.date)}</span>}</> : <span className="tag line">No release yet</span>}</div></div>
      <p className="sub">{platform.lead}</p>
      {main && chosen ? (
        <>
          <Facts rows={facts} />
          <div className="dl-cta"><a className="btn btn-go btn-big" href={main.url} rel="noopener" download data-testid="download-now"><Icon name="download" size={24} />Download for {platform.name}</a>{have.length > 1 && <a className="btn btn-line btn-big" href="#all-files">Other formats</a>}</div>
          <div className="stack"><h3>How to install</h3>{install(main)}</div>
          {have.length > 1 && <div className="stack" id="all-files"><h3>All files for {BUILDS[chosen].arch}</h3><ul className="dl-files">{have.map((f) => <FileRow key={f.file} f={f} />)}</ul></div>}
        </>
      ) : (
        <div className="dl-states" data-testid="unavailable">
          <Note tone="warn" icon="download2"><b>Not available yet for {platform.name}{arch !== 'unknown' && os !== 'android' ? ` on ${arch === 'arm64' ? 'ARM64' : 'x64'}` : ''}.</b> {s.state === 'failed' ? `The list of releases could not be read (${s.why.toLowerCase()}).` : view ? `Version ${view.release.version} has no file for this system and processor.` : 'No release has been published yet.'} Nothing is linked here that does not exist.</Note>
          <div className="dl-cta"><PlayGo size="big">Play in the browser instead</PlayGo>{RELEASES_URL && <a className="btn btn-line btn-big" href={RELEASES_URL} rel="noopener noreferrer">All releases</a>}</div>
        </div>
      )}
      {os === 'android' && <Note tone={CONFIG.stores.googlePlay ? '' : 'warn'} icon="android">{CONFIG.stores.googlePlay ? <><b>Google Play:</b> the app is also listed there. <a className="text-link" href={CONFIG.stores.googlePlay} rel="noopener noreferrer">Open the Google Play page</a>.</> : <><b>Google Play:</b> not listed yet. The APK above is the only way to install the app until it is.{view && view.release.assets.some((a) => withheld(a.name)) ? ' A package for Google Play was built for this version, but it is not offered here: it needs the lasting key of the publisher before it can be published.' : ''}</>}</Note>}
      {os === 'android' && !main && <p className="small sub">The app is the same on every Android processor — arm64-v8a, armeabi-v7a and x86_64 — so there is one APK and no separate ARM64 or ARMv7 files.</p>}
      {missing.length > 0 && view && <p className="small sub" data-testid="missing">Not in version {view.release.version}: {missing.map((t) => BUILDS[t].arch).join('; ')}.</p>}
      {others.length > 0 && <div className="stack"><h3>Other {platform.name} files in version {view?.release.version}</h3><ul className="dl-files">{others.map((f) => <FileRow key={f.file} f={f} />)}</ul></div>}
      {view && <div className="row">{view.sums && <a className="text-link" href={view.sums.url} rel="noopener">Checksums (SHA256SUMS.txt)</a>}<Go href="/releases" tone="line" size="small" icon="file">Release notes</Go><a className="text-link" href={view.release.url} rel="noopener noreferrer">This release on GitHub</a></div>}
    </div>
  );
}
function NoRelease({ s }: { s: State<Release[]> }) {
  return (
    <div className="dl-main" id="dl-panel">
      <div className="dl-head"><Icon name="download2" size={36} /><h2 className="dl-title">No files are published yet</h2></div>
      <div className="dl-states">
        <Note tone="warn" icon="info">{s.state === 'failed' ? <><b>The list of releases could not be read</b> ({s.why.toLowerCase()}), so this page cannot say which files exist.</> : !CONFIG.repository ? <><b>The downloads are connected to the GitHub releases of the project, and this copy of the website has not been told which repository that is.</b> Until it is, no file is linked here.</> : <><b>There is no published release yet.</b> As soon as the first one is published, its files appear here by themselves, with their version, size and release date.</>}</Note>
        <p>What exists today, and for which systems the release tools of the project are set up to make files:</p>
      </div>
      <Rise className="table-wrap" tabIndex={0}><table className="data" data-testid="no-release-table"><thead><tr><th scope="col">System</th><th scope="col">Processors</th><th scope="col">File formats</th><th scope="col">State</th></tr></thead><tbody>
        <tr><th scope="row">Browser</th><td>Any</td><td>Web page</td><td><span className="tag lime">Available now</span> <PlayLink>Play</PlayLink></td></tr>
        {SET_UP.map(([name, archs, formats]) => <tr key={name}><th scope="row">{name}</th><td>{archs.map((a) => <span key={a} className="sub" style={{ display: 'block' }}>{a}</span>)}</td><td>{formats.join(' · ')}</td><td><span className="tag line">No file published yet</span></td></tr>)}
        <tr><th scope="row">iPhone and iPad</th><td>arm64</td><td>App Store or TestFlight only</td><td><span className="tag line">No App Store page named yet</span></td></tr></tbody></table></Rise>
      <div className="dl-cta"><PlayGo size="big">Play in the browser now</PlayGo>{RELEASES_URL && <a className="btn btn-line btn-big" href={RELEASES_URL} rel="noopener noreferrer">Releases on GitHub</a>}</div>
    </div>
  );
}
export function Downloads() {
  // The system is chosen after the page is in a browser: the built HTML is the same for everybody.
  const s = useStore(releases), [dev, setDev] = useState<{ os: OS | null; arch: Arch } | null>(null), [os, setOs] = useState<OS>('windows'), [arch, setArch] = useState<Arch>('x64');
  useEffect(() => {
    void loadReleases();
    const mine = guessDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0), h = location.hash.slice(1);
    setDev(mine); if (mine.os) setOs(mine.os); if (mine.arch) setArch(mine.arch);
    if (h === 'ios' || PLATFORMS.some((p) => p.id === h)) setOs(h as OS);
  }, []);
  useEffect(() => {
    if (s.state !== 'ok' || !dev?.os || s.value.some((r) => viewRelease(r).files.some((f) => BUILDS[f.target].platform === dev.os))) return;
    const first = (Object.keys(BUILDS) as TargetId[]).find((t) => s.state === 'ok' && s.value.some((r) => viewRelease(r).files.some((f) => f.target === t))); if (first) setOs(BUILDS[first].platform);
  }, [s.state, dev]);
  const latest = s.state === 'ok' ? newest(s.value) : null, view = latest ? viewRelease(latest) : null, viewOrNull = view && view.files.length ? view : null;
  const mine = viewOrNull ? recommend(viewOrNull.files, dev?.os ?? null, dev?.arch ?? 'unknown') : null;
  return (
    <>
      <PageHead eyebrow="Downloads" title="Get YEK! Arena" lead="One game for Windows, macOS, Linux, Android and the browser. Choose your system and your processor; the page offers the file that fits, and only if it has been published.">
        <div className="row"><span className="livestat"><Icon name="info" size={18} />This page only links files that exist. What is missing is named as missing.</span></div>
      </PageHead>
      <section className="section tight"><div className="wrap">
        {viewOrNull && dev?.os && mine && <p className="small sub" style={{ marginBottom: '0.9rem' }}>It looks like you are on <b style={{ color: '#fff' }}>{PLATFORMS.find((p) => p.id === dev.os)?.name}{dev.arch !== 'unknown' && dev.os !== 'android' && dev.os !== 'ios' ? `, ${dev.arch === 'arm64' ? 'ARM' : 'x64'} processor` : ''}</b>. You can choose another system below.</p>}
        {viewOrNull && dev && !dev.os && <p className="small sub" style={{ marginBottom: '0.9rem' }}>Your device did not say which system it runs. Choose it below.</p>}
        <div className="stack" style={{ gap: '1rem' }}><Bar os={os} arch={arch} setOs={setOs} setArch={setArch} view={viewOrNull} />{viewOrNull || os === 'ios' || s.state === 'loading' ? <Panel key={`${os}-${arch}-${s.state}`} os={os} arch={arch} s={s} /> : <NoRelease key="none" s={s} />}</div>
      </div></section>
      <section className="section deep" aria-labelledby="all-title"><div className="wrap">
        <SectionHead eyebrow="Every system and processor" title={<>What is built, and what is not.</>} lead="The same list the release tools work from. A build is offered here only when its file is on a published release." id="all-title" />
        <Rise className="table-wrap" tabIndex={0}><table className="data" data-testid="matrix"><thead><tr><th scope="col">System</th><th scope="col">Processor</th><th scope="col">Formats</th><th scope="col">State</th></tr></thead><tbody>
          {(Object.keys(BUILDS) as TargetId[]).map((t) => { const b = BUILDS[t], have = viewOrNull ? viewOrNull.files.filter((f) => f.target === t) : []; return <tr key={t} data-target={t}><th scope="row">{PLATFORMS.find((p) => p.id === b.platform)?.name}</th><td>{b.arch}{b.also.length > 0 && <span className="sub">Also called {b.also.join(', ')}</span>}</td><td>{(Object.keys(FORMAT_NAME) as Format[]).filter((f) => (t === 'android' ? f === 'apk' : t === 'windows-x64' || t === 'windows-arm64' ? f === 'exe' || f === 'msi' : t === 'linux-x64' || t === 'linux-arm64' ? f === 'AppImage' || f === 'deb' || f === 'rpm' : f === 'dmg')).map((f) => `.${f}`).join(' · ')}</td>
            <td>{have.length ? <><span className="tag lime">Available</span> <span className="sub">{have.map((f) => sizeText(f.size)).join(' · ')} in {viewOrNull?.release.version}</span></> : <span className="tag line">Not available yet</span>}</td></tr>; })}
          <tr data-target="ios"><th scope="row">iPhone and iPad</th><td>arm64</td><td>App Store</td><td>{CONFIG.stores.appStore ? <a className="text-link" href={CONFIG.stores.appStore} rel="noopener noreferrer">Open the App Store page</a> : <span className="tag line">Not in the App Store yet</span>}</td></tr>
          <tr data-target="browser"><th scope="row">Browser</th><td>Any</td><td>Web page</td><td><span className="tag lime">Available now</span> <PlayLink>Play</PlayLink></td></tr>
        </tbody></table></Rise>
        <p className="small sub" style={{ marginTop: '0.8rem' }}><b style={{ color: '#fff' }}>Why there is one Android file:</b> the app has no compiled code of its own, so files called arm64-v8a, armeabi-v7a and x86_64 would be three identical copies. One APK runs on all three. 32-bit Windows is not supported.</p>
        <p className="small sub" style={{ marginTop: '0.4rem' }}><b style={{ color: '#fff' }}>Why 32-bit systems are not listed:</b> Windows on ARM runs apps made for x64 itself. Android devices with only a 32-bit ARM processor cannot run the app; phones with 64-bit ARM run the same APK. iPhone and iPad use the App Store only.</p>
      </div></section>
      <section className="section" aria-labelledby="how-title"><div className="wrap"><div className="split" style={{ alignItems: 'start' }}>
        <Rise className="stack"><SectionHead eyebrow="After the download" title={<>Installing, in three lines.</>} id="how-title" />
          <ul className="steps"><li><b>Check the file.</b> Compare it with <code>SHA256SUMS.txt</code> on the release page: <code>sha256sum --check --ignore-missing SHA256SUMS.txt</code>.</li><li><b>Install it.</b> The steps for each file are shown with the file, above.</li><li><b>Take a seat.</b> Offline play starts without an account. Online play needs an account or a guest session, and the address of the online server is built into the app.</li></ul><p className="sub small">The installers of the first versions were built and started only on the system they were made on, without signing keys. The project’s test guide says for every system what was tried, and what was not.</p></Rise>
        <Rise className="stack" delay={90}><div className="card-box stack"><h3>Taking your progress along</h3><p>Online accounts work in every app and in the browser, as long as they use the same online server. What a device keeps without an account stays on that device.</p></div>
          <Rise className="card-box stack" delay={80}><h3>More detail</h3><p>Installation for every file, including what the systems warn about when a build is not signed, is described in the project documentation.</p>{DOCS ? <a className="text-link" href={`${DOCS}INSTALL.md`} rel="noopener noreferrer">Read the installation guide</a> : <p className="small">The address of the source code has not been set in this copy of the website.</p>}</Rise></Rise>
      </div></div></section>
      <section className="section tight deep"><div className="wrap"><Rise className="card-box stack lime-edge" style={{ maxWidth: '60rem' }}><h3>Play without installing anything</h3><p>The game runs in this browser as well. Offline play works straight away.</p><div className="row"><PlayGo>Play now</PlayGo></div></Rise></div></section>
    </>
  );
}
export default Downloads;
