import { Injectable, inject } from '@angular/core';

import { TranslocoService } from '@jsverse/transloco';

const ELIDES = /^[aàâeéèêëiîïoôöuùûühœæ]/i;

export const deviceName = (userAgent: string, maxTouchPoints: number): string => {
  if (userAgent.includes('iPhone')) {
    return 'iPhone';
  }
  if (userAgent.includes('iPad') || (userAgent.includes('Macintosh') && maxTouchPoints > 1)) {
    return 'iPad';
  }
  if (userAgent.includes('Macintosh')) {
    return 'Mac';
  }
  return userAgent.includes('Android') ? 'Android' : 'computer';
};

@Injectable({ providedIn: 'root' })
export class DeviceLabel {
  #translocoService = inject(TranslocoService);

  for(firstName: string): string {
    const name = deviceName(navigator.userAgent, navigator.maxTouchPoints);
    const device = name === 'computer' ? this.#translocoService.translate('device.computer') : name;
    const key = ELIDES.test(firstName) ? 'device.passkeyElided' : 'device.passkey';

    return this.#translocoService.translate(key, { device, name: firstName });
  }
}
