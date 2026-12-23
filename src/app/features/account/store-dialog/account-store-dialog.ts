import { Component, output, signal } from '@angular/core';

import { UiSheet } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { StoreForm } from '@core/store-form/store-form';

@Component({
  selector: 'app-account-store-dialog',
  imports: [StoreForm, TranslocoPipe, UiSheet, UpdateHoldDirective],
  template: `<ui-sheet
    appUpdateHold
    [closeLabel]="'account.close' | transloco"
    [dismissible]="!busy()"
    [title]="'account.newStore' | transloco"
    (closed)="closed.emit()"
  >
    <app-store-form class="mt-4" (busy)="busy.set($event)" (cancelled)="closed.emit()" (created)="added.emit()" />
  </ui-sheet>`,
  host: { class: 'contents' },
})
export class AccountStoreDialog {
  readonly added = output<void>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
}
