import { createAuthClient } from 'better-auth/client';
import { usernameClient } from 'better-auth/client/plugins';
import { STUDIO_AUTH_PATH } from '../director/studioAuth';

export const studioAuthClient = createAuthClient({
  basePath: STUDIO_AUTH_PATH,
  plugins: [usernameClient()],
});

export const studioAuthenticationRequired = window.__ENV__?.STUDIO_AUTH_REQUIRED === true;
