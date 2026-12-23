import { provideHttpClient } from '@angular/common/http';
import { inputBinding } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';

import { article, listApi, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListArticleDialog } from './list-article-dialog';

describe('ListArticleDialog', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should say at once that an article the catalogue no longer holds is gone', async () => {
    listApi([]);
    await render(ListArticleDialog, {
      bindings: [inputBinding('article', () => article('cream', 'Crème'))],
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideHttpClient(),
        provideTranslocoScope('list'),
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    TestBed.tick();

    expect(await screen.findByRole('alert')).toHaveTextContent('Cet article a été supprimé');
    expect(screen.getByRole('textbox', { name: 'Nom de l’article' })).toHaveValue('Crème');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });
});
