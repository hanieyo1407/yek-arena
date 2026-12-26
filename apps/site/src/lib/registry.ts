import type { ComponentType } from 'react';
import type { PageKey } from './paths.ts';
import { About } from '../pages/about.tsx';
import { Downloads } from '../pages/downloads.tsx';
import { Features } from '../pages/features.tsx';
import { Home } from '../pages/home.tsx';
import { PlayPage } from '../pages/play.tsx';
import { Privacy } from '../pages/privacy.tsx';
import { Releases } from '../pages/releases.tsx';
import { Terms } from '../pages/terms.tsx';

/** One component for every page of the website. The build makes an HTML file from each of them; the browser shows the same ones. */
export const PAGE_VIEW: Record<PageKey, ComponentType> = {
  home: Home, play: PlayPage, features: Features, downloads: Downloads, releases: Releases, about: About, privacy: Privacy, terms: Terms,
};
