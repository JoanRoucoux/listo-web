import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { ErrorCode, type ImportedRecipe } from '@core/api-client/listoAPI.schemas';
import { RecipeService } from '@core/api-client/recipe/recipe.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { answerMayBeLost } from '@core/shopping-list/server-list';

import { type RecipeForm, formOfImport, webAddress } from '../recipe-draft';

export type ImportFailure = 'address' | 'page' | 'empty' | 'often' | 'offline' | 'unreachable';

export type Import = { form: RecipeForm; site: string } | { failure: ImportFailure };

const PATIENCE = { timeout: 20_000 };
const SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;
const HOST = /^https?:\/\/[^\s/]+\.[^\s]+$/i;

const addressOf = (typed: string): string | undefined => {
  const text = typed.trim();
  const address = webAddress(SCHEME.test(text) ? text : `https://${text}`);
  return address && HOST.test(address) ? address : undefined;
};

@Injectable()
export class RecipeCreateStore {
  #recipeService = inject(RecipeService);
  #catalogue = inject(CatalogueStore);
  #window = inject(DOCUMENT).defaultView!;

  async import(typed: string): Promise<Import> {
    const url = addressOf(typed);
    if (!url) {
      return { failure: 'address' };
    }
    try {
      const imported: ImportedRecipe = await firstValueFrom(this.#recipeService.importRecipe({ url }, PATIENCE));
      return { form: formOfImport(imported, this.#catalogue.articles()), site: imported.site };
    } catch (error) {
      return { failure: this.#failureOf(error) };
    }
  }

  #failureOf(error: unknown): ImportFailure {
    const code = problemCode(error);
    if (code === ErrorCode['page-without-recipe']) {
      return 'empty';
    }
    if (code === ErrorCode['page-unreachable']) {
      return 'page';
    }
    if (problemStatus(error) === 429) {
      return 'often';
    }
    if (!answerMayBeLost(error)) {
      return 'address';
    }
    return this.#window.navigator.onLine ? 'unreachable' : 'offline';
  }
}
