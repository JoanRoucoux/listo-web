import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiAvatar } from '@joanroucoux/listo-ui/avatar';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { followSession } from '@core/session/follow-session';
import { type ThemePreference, ThemeStore } from '@core/theme/theme-store';

import { ENROLMENT_PATHS } from '@features/enrolment/contract/enrolment-paths';
import { LIST_PATHS } from '@features/list/contract/list-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { frenchDay } from './account-dates';
import { AccountStore } from './account-store';
import { AccountInviteDialog } from './invite-dialog/account-invite-dialog';
import { AccountNotebook } from './notebook/account-notebook';
import { AccountPasskeys } from './passkeys/account-passkeys';
import { AccountStoreDialog } from './store-dialog/account-store-dialog';

const THEME_ORDER: ThemePreference[] = ['light', 'dark', 'system'];

@Component({
  selector: 'app-account-page',
  imports: [
    HeadingFocus,
    AccountInviteDialog,
    AccountNotebook,
    AccountPasskeys,
    AccountStoreDialog,
    RouterLink,
    TranslocoPipe,
    UiAisleBand,
    UiAlert,
    UiAvatar,
    UiButton,
    UiCard,
    UiIconButton,
    UiListRow,
    UiSegmented,
  ],
  providers: [AccountStore],
  templateUrl: './account-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-9' },
})
export class AccountPage {
  #store = inject(AccountStore);
  #router = inject(Router);
  #themeStore = inject(ThemeStore);
  #translocoService = inject(TranslocoService);

  protected readonly member = this.#store.member;
  protected readonly household = this.#store.household;
  protected readonly stores = this.#store.stores;
  protected readonly loadFailed = this.#store.loadFailed;
  protected readonly signingOut = this.#store.signingOut;
  protected readonly signOutFailed = this.#store.signOutFailed;
  protected readonly members = computed(() =>
    this.#store.members().map((member) => ({ ...member, joined: frenchDay(member.joinedAt) })),
  );
  protected readonly inviting = signal(false);
  protected readonly adding = signal(false);
  protected readonly listPath = LIST_PATHS.home;
  protected readonly storePath = LIST_PATHS.store;
  protected readonly articlesPath = LIST_PATHS.articles;

  protected readonly theme = this.#themeStore.preference;
  protected readonly themes = THEME_ORDER.map((value) => ({
    value,
    label: this.#translocoService.translate(`account.themes.${value}`),
  }));

  constructor() {
    followSession();
  }

  protected storeAdded(): void {
    this.adding.set(false);
    this.#store.reload();
  }

  protected pickTheme(value: SegmentedValue | undefined): void {
    this.#themeStore.set(value as ThemePreference);
  }

  protected reload(): void {
    this.#store.reload();
  }

  protected async signOut(): Promise<void> {
    if (await this.#store.signOut()) {
      await this.#router.navigateByUrl(ENROLMENT_PATHS.signIn);
    }
  }
}
