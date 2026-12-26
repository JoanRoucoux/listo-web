import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, maxLength, pattern, required } from '@angular/forms/signals';
import { Router } from '@angular/router';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { WelcomeAisles } from './aisles/welcome-aisles';
import { WelcomeBar } from './bar/welcome-bar';
import { KeyboardInset } from './keyboard/keyboard-inset';
import { WelcomeStore } from './welcome-store';

const STORE_SUGGESTIONS = ['Auchan', 'Carrefour', 'E.Leclerc', 'Lidl', 'Intermarché', 'Monoprix', 'Marché'];

const FIRST_AISLES: Aisle[] = ['fruits-vegetables', 'fresh', 'grocery', 'frozen', 'hygiene'];

@Component({
  selector: 'app-welcome-page',
  imports: [
    FormField,
    HeadingFocus,
    TranslocoPipe,
    UiCard,
    UiChip,
    UiField,
    UiIcon,
    UiIconButton,
    UiInput,
    WelcomeAisles,
    WelcomeBar,
  ],
  providers: [KeyboardInset, WelcomeStore],
  templateUrl: './welcome-page.html',
  host: { class: 'mx-auto flex min-h-full max-w-(--column) flex-col' },
})
export class WelcomePage {
  #store = inject(WelcomeStore);
  #router = inject(Router);

  protected readonly step = this.#store.step;
  protected readonly skipped = this.#store.skipped;
  protected readonly pending = this.#store.pending;
  protected readonly inviting = this.#store.inviting;
  protected readonly unreachable = this.#store.unreachable;
  protected readonly link = this.#store.link;
  protected readonly copied = this.#store.copied;
  protected readonly copyFailed = this.#store.copyFailed;
  protected readonly keyboard = inject(KeyboardInset).height;
  protected readonly suggestions = STORE_SUGGESTIONS;

  protected readonly aisles = signal(FIRST_AISLES);
  readonly #model = signal({
    household: inject(TranslocoService).translate('onboarding.household.default'),
    store: '',
  });
  protected readonly form = form(this.#model, (path) => {
    for (const name of [path.household, path.store]) {
      required(name);
      maxLength(name, 40);
      pattern(name, /\S/);
    }
  });

  protected readonly household = computed(() => this.#model().household.trim());
  protected readonly store = computed(() => this.#model().store.trim());
  protected readonly shownLink = computed(() => this.link()?.replace(/^https?:\/\//, ''));
  protected readonly countKey = computed(() =>
    this.aisles().length > 1 ? 'onboarding.aisleCount' : 'onboarding.oneAisle',
  );
  protected readonly canGoBack = computed(() => this.step() === 'store' || this.step() === 'aisles');
  protected readonly stepNumber = computed(() => this.#store.index() + 1);
  protected readonly segments = computed(() => {
    const current = this.#store.index();
    return [0, 1, 2, 3].map((segment) =>
      segment < current ? 'bg-(--mark)' : segment === current ? 'bg-(--ink)' : 'bg-(--rule)',
    );
  });
  protected readonly blocked = computed(() => {
    const step = this.step();
    if (step === 'household') {
      return this.form.household().invalid();
    }
    if (step === 'store') {
      return this.form.store().invalid();
    }
    return this.pending() || this.aisles().length === 0;
  });

  protected back(): void {
    this.#store.back();
  }

  protected next(): void {
    if (this.blocked()) {
      return;
    }
    if (this.step() === 'aisles') {
      void this.#store.create({ name: this.household(), storeName: this.store(), aisles: this.aisles() });
    } else {
      this.#store.next();
    }
  }

  protected skip(): void {
    void this.#store.create(
      { name: this.household(), storeName: this.store(), aisles: FIRST_AISLES },
      { aislesLater: true },
    );
  }

  protected suggest(name: string): void {
    this.#model.update((model) => ({ ...model, store: name }));
  }

  protected invite(): void {
    void this.#store.invite();
  }

  protected share(url: string): void {
    void this.#store.share(url);
  }

  protected copy(url: string): void {
    void this.#store.copy(url);
  }

  protected later(): void {
    this.#store.next();
  }

  protected async leave(): Promise<void> {
    await this.#router.navigateByUrl(await this.#store.leave());
  }
}
