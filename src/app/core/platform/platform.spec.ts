import { TestBed } from '@angular/core/testing';

import { Platform } from './platform';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

describe('Platform', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  const share = vi.fn<(data: ShareData) => Promise<void>>();

  const create = (navigator: object, standalone = false): Platform => {
    vi.stubGlobal('navigator', navigator);
    vi.stubGlobal('matchMedia', () => ({ matches: standalone }));
    return TestBed.inject(Platform);
  };

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue();
    share.mockReset().mockResolvedValue();
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [{ userAgent: IPHONE, maxTouchPoints: 5 }, false, true],
    [{ userAgent: MAC, maxTouchPoints: 5 }, false, true],
    [{ userAgent: MAC, maxTouchPoints: 0 }, false, false],
    [{ userAgent: IPHONE, maxTouchPoints: 5 }, true, false],
    [{ userAgent: IPHONE, maxTouchPoints: 5, standalone: true }, false, false],
  ])('should tell an iOS browser tab apart: %o, standalone %s', (navigator, standalone, expected) => {
    expect(create(navigator, standalone).isIosBrowser()).toBe(expected);
  });

  it.each([
    [IPHONE, true, 'face-id'],
    [MAC, false, 'key'],
    ['Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X)', false, 'key'],
    ['Mozilla/5.0 (Linux; Android 16) Chrome/142.0', false, 'key'],
  ])('should word the passkey after the device: %s', (userAgent, iphone, icon) => {
    const platform = create({ userAgent });

    expect(platform.isIphone()).toBe(iphone);
    expect(platform.passkeyIcon()).toBe(icon);
  });

  it('should treat a browser that cannot tell its display mode as a tab', () => {
    vi.stubGlobal('navigator', { userAgent: IPHONE, maxTouchPoints: 5 });
    vi.stubGlobal('matchMedia', undefined);

    expect(TestBed.inject(Platform).isInstalled()).toBe(false);
  });

  it('should copy a text', async () => {
    await expect(create({ clipboard: { writeText } }).copy('code')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('code');
  });

  it('should say when the text cannot be copied', async () => {
    await expect(create({}).copy('code')).resolves.toBe(false);
  });

  it('should open the share sheet of the device', async () => {
    await expect(create({ share, clipboard: { writeText } }).share('https://listo.test/i#t')).resolves.toBe('shared');

    expect(share).toHaveBeenCalledWith({ url: 'https://listo.test/i#t' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('should do nothing more when the share sheet is closed', async () => {
    share.mockRejectedValue(new DOMException('closed', 'AbortError'));

    await expect(create({ share, clipboard: { writeText } }).share('u')).resolves.toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it.each([
    ['there is no share sheet', (): object => ({ clipboard: { writeText } })],
    ['sharing fails', (): object => ({ share: () => Promise.reject(new Error('no')), clipboard: { writeText } })],
  ])('should copy the link when %s', async (_, navigator) => {
    await expect(create(navigator()).share('u')).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('u');
  });

  it('should fail when it can neither share nor copy', async () => {
    await expect(create({}).share('u')).resolves.toBe('failed');
  });
});
