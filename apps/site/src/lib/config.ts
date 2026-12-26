/**
 * What the website needs to know about where it is, what is behind it and who publishes it.
 * Everything here is set when the site is built, from `site.config.json` (see docs/WEBSITE.md).
 * An empty value means "not provided yet", and the page then says so instead of showing something that does not exist.
 */
export interface Owner {
  name: string;
  /** What this person does for YEK! Arena, as the owner wrote it. */
  role: string;
  /** A studio or group the owner named, if one was named. */
  group: string;
  email: string;
  phone: string;
  /** A GitHub account name, without the address in front. */
  github: string;
}
export interface SiteConfig {
  /** `owner/name` on GitHub, for releases and the source. Empty: no releases are asked for. */
  repository: string;
  /** Address of the online server (https://…). Empty when the website is served by the server itself, as it is by default. */
  server: string;
  /** The public address of this website (https://…). Empty: relative links and no sitemap. */
  url: string;
  /** Where the game is, with its closing slash. */
  play: string;
  stores: { googlePlay: string; appStore: string };
  /** Who owns and develops the game. Empty until the owner has been named. */
  owners: Owner[];
  country: string;
  /** The name after the © sign. Empty: the names of the owners. */
  publisher: string;
  /** E-mail addresses: for players, for security reports, and for questions about personal data. */
  contact: string[]; security: string[]; privacy: string[];
  /** Who runs the online service, and how to reach them. */
  operator: string; networkContact: string[];
  /** Builds the publisher has by hand that are not on a release, as `version:target:format`. */
  notes: string[];
}
const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown, max = 8) => (Array.isArray(v) ? v.map((x) => text(x)).filter(Boolean).slice(0, max) : text(v) ? text(v).split(/[\s,]+/).filter(Boolean).slice(0, max) : []);
const mail = (v: string) => /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v);
const site = (v: string) => (/^https:\/\/[^\s]+$/.test(v) ? v.replace(/\/+$/, '') : '');
const name = (v: string) => (/^[A-Za-z0-9-]{1,39}$/.test(v) ? v : '');

/** Reads the block of settings the build wrote into the page, and keeps only what has the right shape. */
function read(): SiteConfig {
  let raw: Record<string, unknown> = {};
  try { const el = document.getElementById('yek-config'); if (el?.textContent) raw = JSON.parse(el.textContent) as Record<string, unknown>; } catch { raw = {}; }
  const owners = (Array.isArray(raw.owners) ? raw.owners : []).slice(0, 6).map((o: Record<string, unknown>): Owner => ({
    name: text(o?.name, 80), role: text(o?.role, 60), group: text(o?.group, 40), email: text(o?.email, 120), phone: text(o?.phone, 40), github: name(text(o?.github, 40)),
  })).filter((o: Owner) => o.name);
  const stores = (raw.stores ?? {}) as Record<string, unknown>;
  return {
    repository: text(raw.repository, 140), server: site(text(raw.server)), url: site(text(raw.url)),
    play: (() => { const p = text(raw.play, 200) || '/play/'; return p.endsWith('/') ? p : `${p}/`; })(),
    stores: { googlePlay: site(text(stores.googlePlay)), appStore: site(text(stores.appStore)) },
    owners, country: text(raw.country, 60), publisher: text(raw.publisher, 120),
    contact: list(raw.contact).filter(mail),
    security: list(raw.security).filter(mail),
    privacy: list(raw.privacy).filter(mail),
    operator: text(raw.operator, 160), networkContact: list(raw.networkContact, 8),
    notes: list(raw.notes, 40).map((x) => x.toLowerCase()),
  };
}
export const CONFIG: SiteConfig = read();
/** The online server the game talks to when this website is served without one of its own. */
export const GAME_SERVER = (() => { try { const el = document.querySelector('meta[name="yek-game-server"]'); return site((el?.getAttribute('content') ?? '').trim()); } catch { return ''; } })();
export const VERSION = __VERSION__;
/** The address of the game. `to` is a place inside it, such as `practice` or `join/ABCDE`. */
export const playUrl = (to = '') => `${CONFIG.play}${to ? `#/${to.replace(/^\/+/, '')}` : ''}`;
export const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(CONFIG.repository) ? CONFIG.repository : '';
export const REPO_URL = REPO ? `https://github.com/${REPO}` : '';
export const RELEASES_URL = REPO ? `${REPO_URL}/releases` : '';
/** What the publisher has had built so far, one build per line, as in docs/RELEASE.md. Empty until the publisher says so. */
export const NOTES: string[] = CONFIG.notes;
/** The online server this website asks for its figures: the one the game talks to. Empty when this website brings no online server and none is set. */
export const SERVER = CONFIG.server || GAME_SERVER;
/** Where the documentation of the source code is. Empty when no repository has been named. */
export const DOCS = REPO ? `${REPO_URL}/blob/HEAD/docs/` : '';
export const APP_NAME = 'YEK! Arena', TAGLINE = 'The Next Move Is Yours.', CHANGELOG = __CHANGELOG__;
/** Who publishes the game, in one line. Empty when nobody has been named yet. */
export const PUBLISHER = CONFIG.publisher || CONFIG.owners.map((o) => (o.group ? `${o.name} (${o.group})` : o.name)).join(' and ');
/** The contact addresses that apply, each falling back to the general contact addresses. */
export const CONTACT = CONFIG.contact, SECURITY = CONFIG.security.length ? CONFIG.security : CONFIG.contact, PRIVACY = CONFIG.privacy.length ? CONFIG.privacy : CONFIG.contact;
export const isPhone = (v: string) => /^\+?[\d\s()-]{7,20}$/.test(v) && v.replace(/\D/g, '').length >= 7;
export const telHref = (v: string) => `tel:${v.replace(/[^\d+]/g, '')}`;
export const mailHref = (v: string) => `mailto:${v}`;
