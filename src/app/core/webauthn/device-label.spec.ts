import { TestBed } from '@angular/core/testing';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/fr.json';
import { DeviceLabel, deviceName } from './device-label';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36';

describe('deviceName', () => {
  it.each([
    [IPHONE, 5, 'iPhone'],
    ['Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X)', 5, 'iPad'],
    [MAC, 5, 'iPad'],
    [MAC, 0, 'Mac'],
    [ANDROID, 5, 'Android'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'computer'],
  ])('should name %s with %i touch points %s', (userAgent, touchPoints, expected) => {
    expect(deviceName(userAgent, touchPoints)).toBe(expected);
  });
});

describe('DeviceLabel', () => {
  const label = (firstName: string): string => {
    TestBed.configureTestingModule({ imports: [getTranslocoTestingModule({ langs: { fr: french } })] });
    return TestBed.inject(DeviceLabel).for(firstName);
  };

  afterEach(() => vi.unstubAllGlobals());

  const onDevice = (userAgent: string, maxTouchPoints: number): void => {
    vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
  };

  it.each([
    ['Sam', 'iPhone de Sam'],
    ['Alex', 'iPhone d’Alex'],
    ['Élise', 'iPhone d’Élise'],
    ['Hugo', 'iPhone d’Hugo'],
  ])('should label the passkey of %s %s', (firstName, expected) => {
    onDevice(IPHONE, 5);

    expect(label(firstName)).toBe(expected);
  });

  it('should call an unknown device a computer', () => {
    onDevice('Mozilla/5.0 (X11; Linux x86_64)', 0);

    expect(label('Sam')).toBe('Ordinateur de Sam');
  });
});
