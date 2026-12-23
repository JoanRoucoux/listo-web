import { Injectable, inject } from '@angular/core';

import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage, type KeptDraft } from '@core/storage/device-storage';

import { type RecipeForm, differs } from '../recipe-draft';

export type StoredDraft = { recipeId?: string; form: RecipeForm; base?: RecipeForm; site?: string };

const DELAY_MS = 300;

const isReadable = (kept: KeptDraft): boolean => {
  const form = (kept as Partial<StoredDraft>).form;
  return typeof form?.name === 'string' && [form.labels, form.ingredients, form.steps].every(Array.isArray);
};

@Injectable()
export class DraftKeeper {
  #storage = inject(DeviceStorage);
  #owner = inject(DeviceOwner);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #wrote = false;
  #member: string | undefined;

  async find(): Promise<StoredDraft | undefined> {
    const owner = this.#ownerId();
    const kept = owner ? await this.#storage.read(owner, 'draft') : undefined;
    if (!kept || isReadable(kept)) {
      return (kept ?? undefined) as StoredDraft | undefined;
    }
    this.drop();
    return undefined;
  }

  keep(draft: StoredDraft): void {
    clearTimeout(this.#timer);
    this.#wrote = true;
    const owner = this.#ownerId();
    this.#timer = setTimeout(() => this.#write(owner, draft), DELAY_MS);
  }

  keepNow(draft: StoredDraft): void {
    clearTimeout(this.#timer);
    this.#wrote = true;
    this.#write(this.#ownerId(), draft);
  }

  release(): void {
    if (this.#wrote) {
      this.drop();
    }
  }

  drop(): void {
    clearTimeout(this.#timer);
    this.#wrote = false;
    this.#write(this.#ownerId(), null);
  }

  async dropOf(recipeId: string): Promise<void> {
    if (this.#wrote || (await this.find())?.recipeId === recipeId) {
      this.drop();
    }
  }

  async dropSent(form: RecipeForm, recipeId?: string): Promise<void> {
    const kept = await this.find();
    const same = form.mutationId
      ? kept?.form.mutationId === form.mutationId
      : !!kept && kept.recipeId === recipeId && !differs(kept.form, form);
    if (same) {
      this.drop();
    }
  }

  #ownerId(): string | undefined {
    return (this.#member ??= this.#owner.id());
  }

  #write(owner: string | undefined, draft: KeptDraft | null): void {
    if (owner) {
      void this.#storage.write(owner, 'draft', draft);
    }
  }
}
