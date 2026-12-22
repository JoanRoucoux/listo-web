import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { firstValueFrom } from 'rxjs';

import { TranslocoHttpLoader } from './transloco-loader';

describe('TranslocoHttpLoader', () => {
  let loader: TranslocoHttpLoader;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    });
    loader = TestBed.inject(TranslocoHttpLoader);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.unstubAllGlobals();
  });

  it('should fetch the translation file of the requested language', async () => {
    const translation = firstValueFrom(loader.getTranslation('fr'));

    httpTesting.expectOne('/i18n/fr.json').flush({ 'pageTitle.sample': 'Exemple' });

    expect(await translation).toEqual({ 'pageTitle.sample': 'Exemple' });
  });

  it('should fetch a lazy scope with its scoped path', async () => {
    const translation = firstValueFrom(loader.getTranslation('sample/fr'));

    httpTesting.expectOne('/i18n/sample/fr.json').flush({ 'list.title': 'Sample' });

    expect(await translation).toEqual({ 'list.title': 'Sample' });
  });

  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 'Continuer avec Face ID'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'Continuer avec ma clé d’accès'],
  ])('should word a scope after the device: %s', async (userAgent, expected) => {
    vi.stubGlobal('navigator', { userAgent });
    const translation = firstValueFrom(loader.getTranslation('sample/fr'));

    httpTesting.expectOne('/i18n/sample/fr.json').flush({
      passkeys: { continue: 'Continuer avec ma clé d’accès', create: 'Créer ma clé d’accès' },
      iphone: { passkeys: { continue: 'Continuer avec Face ID' } },
    });

    expect(await translation).toEqual({ passkeys: { continue: expected, create: 'Créer ma clé d’accès' } });
  });
});
