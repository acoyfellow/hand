import type { Document } from 'foldkit/html';
import type { Model } from './model.ts';
import { PAGE_META } from './pages.ts';
import { brandMain } from './views/brand.ts';
import { brandLabMain } from './views/brand-lab.ts';
import { isDocKey } from './docs/routes.ts';
import { docsPage } from './docs/layout.ts';
import { homeMain } from './views/home.ts';
import type { Child, H } from './views/kit.ts';
import { labMain } from './views/lab.ts';
import { mazeMain } from './views/maze.ts';
import { layout } from './views/layout.ts';
import { notFoundMain } from './views/not-found.ts';

const mainFor = (h: H, model: Model): readonly Child[] => {
  if (isDocKey(model.page)) return docsPage(h, model.page);
  switch (model.page) {
    case 'home':
      return homeMain(h, model);
    case 'lab':
      return labMain(h);
    case 'maze':
      return mazeMain(h);
    case 'brand':
      return brandMain(h, model);
    case 'brandLab':
      return brandLabMain(h, model);
    case 'notFound':
      return notFoundMain(h);
  }
};

export const view = (model: Model, h: H): Document => {
  const meta = PAGE_META[model.page];
  return {
    title: meta.title,
    lang: 'en',
    ...(meta.canonical ? { canonical: meta.canonical } : {}),
    body: layout(h, model.page, mainFor(h, model)),
  };
};
