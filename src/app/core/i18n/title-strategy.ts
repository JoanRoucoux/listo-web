import { Injectable, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

import { TranslocoService } from '@jsverse/transloco';

const APP_TITLE = 'Listo';

@Injectable({
  providedIn: 'root',
})
export class AppTitleStrategy extends TitleStrategy {
  #titleService = inject(Title);
  #translocoService = inject(TranslocoService);

  readonly pageTitle = signal('');

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const titleKey = this.buildTitle(snapshot);
    const pageTitle = titleKey ? this.#translocoService.translate(titleKey) : undefined;

    this.pageTitle.set(pageTitle ?? '');
    this.#titleService.setTitle(pageTitle ? `${pageTitle} | ${APP_TITLE}` : APP_TITLE);
  }
}
