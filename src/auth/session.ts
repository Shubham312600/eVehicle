export type AccessTokenReader = () => Promise<string | null>;

let readAccessToken: AccessTokenReader = async () => null;

/** The app's selected OIDC sign-in SDK should install its secure session reader here. */
export function installAccessTokenReader(reader: AccessTokenReader): void {
  readAccessToken = reader;
}

export async function getAccessToken(): Promise<string | null> {
  return readAccessToken();
}
