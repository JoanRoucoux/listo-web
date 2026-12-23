import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { isNotebookOpen } from './notebook-access-guard';
import { NotebookPage } from './notebook-page';

export const NOTEBOOK_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('notebook')],
    resolve: { translations: preloadScope('notebook') },
    canMatch: [sessionGuard(isNotebookOpen)],
    children: [{ path: '', pathMatch: 'full', component: NotebookPage, title: 'pageTitle.notebook' }],
  },
];
