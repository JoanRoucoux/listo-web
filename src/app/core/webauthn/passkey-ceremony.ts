import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { environment } from '@environments/environment';

import { assertionJSON, attestationJSON } from './credential-json';

export type PasskeyOutcome = 'ok' | 'cancelled' | 'exists' | 'refused' | 'unsupported' | 'failed';

const isDismissal = (error: unknown): boolean =>
  error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError');

const isAlreadyRegistered = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'InvalidStateError';

@Injectable({ providedIn: 'root' })
export class PasskeyCeremony {
  #http = inject(HttpClient);

  isSupported(): boolean {
    return (
      typeof PublicKeyCredential !== 'undefined' &&
      typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function' &&
      typeof PublicKeyCredential.parseCreationOptionsFromJSON === 'function'
    );
  }

  async authenticate(): Promise<PasskeyOutcome> {
    if (!this.isSupported()) {
      return 'unsupported';
    }

    try {
      const optionsJSON = await this.#post('/webauthn/authenticate/options', null);
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(
        optionsJSON as PublicKeyCredentialRequestOptionsJSON,
      );

      let credential: Credential | null;
      try {
        credential = await navigator.credentials.get({ publicKey });
      } catch (error) {
        return isDismissal(error) ? 'cancelled' : 'failed';
      }

      const response = (await this.#post('/login/webauthn', assertionJSON(credential as PublicKeyCredential))) as {
        authenticated: boolean;
      };

      return response.authenticated ? 'ok' : 'refused';
    } catch (error) {
      return this.#isUnauthorized(error) ? 'refused' : 'failed';
    }
  }

  async register(label: string): Promise<PasskeyOutcome> {
    if (!this.isSupported()) {
      return 'unsupported';
    }

    try {
      const optionsJSON = await this.#post('/webauthn/register/options', null);
      const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(
        optionsJSON as PublicKeyCredentialCreationOptionsJSON,
      );

      let credential: Credential | null;
      try {
        credential = await navigator.credentials.create({ publicKey });
      } catch (error) {
        if (isAlreadyRegistered(error)) {
          return 'exists';
        }
        return isDismissal(error) ? 'cancelled' : 'failed';
      }

      const response = (await this.#post('/webauthn/register', {
        publicKey: { credential: attestationJSON(credential as PublicKeyCredential), label },
      })) as { success: boolean };

      return response.success ? 'ok' : 'failed';
    } catch {
      return 'failed';
    }
  }

  #post(path: string, body: unknown): Promise<unknown> {
    return firstValueFrom(this.#http.post(`${environment.apiBaseUrl}${path}`, body));
  }

  #isUnauthorized(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'status' in error && error.status === 401;
  }
}
