type CredentialJSON<Response> = {
  id: string;
  rawId: string;
  type: string;
  clientExtensionResults: AuthenticationExtensionsClientOutputs;
  authenticatorAttachment?: string;
  response: Response;
};

type AssertionResponseJSON = {
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  userHandle?: string;
};

type AttestationResponseJSON = {
  clientDataJSON: string;
  attestationObject: string;
  transports: string[];
};

const base64Url = (buffer: ArrayBuffer): string => {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const withResponse = <Response>(credential: PublicKeyCredential, response: Response): CredentialJSON<Response> => ({
  id: credential.id,
  rawId: base64Url(credential.rawId),
  type: credential.type,
  clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
  ...(credential.authenticatorAttachment ? { authenticatorAttachment: credential.authenticatorAttachment } : {}),
  response,
});

export const assertionJSON = (credential: PublicKeyCredential): CredentialJSON<AssertionResponseJSON> => {
  const response = credential.response as AuthenticatorAssertionResponse;
  return withResponse(credential, {
    clientDataJSON: base64Url(response.clientDataJSON),
    authenticatorData: base64Url(response.authenticatorData),
    signature: base64Url(response.signature),
    ...(response.userHandle ? { userHandle: base64Url(response.userHandle) } : {}),
  });
};

export const attestationJSON = (credential: PublicKeyCredential): CredentialJSON<AttestationResponseJSON> => {
  const response = credential.response as AuthenticatorAttestationResponse;
  return withResponse(credential, {
    clientDataJSON: base64Url(response.clientDataJSON),
    attestationObject: base64Url(response.attestationObject),
    transports: response.getTransports?.() ?? [],
  });
};
