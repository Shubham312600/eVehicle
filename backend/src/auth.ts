import type { FastifyReply, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { AppConfig } from './config.js';
import { ApiError } from './domain/errors.js';

export type VehicleUser = { subject: string; eligible: boolean };
export type VehicleIdentity = { subject: string; issuer: string };

declare module 'fastify' {
  interface FastifyRequest { vehicleUser?: VehicleUser; vehicleIdentity?: VehicleIdentity; }
}

function readBearer(value: string | undefined): string | null {
  if (!value) return null;
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match?.[1] ?? null;
}

function createVerifier(config: AppConfig) {
  if (config.authMode !== 'oidc') return null;
  const jwks = createRemoteJWKSet(new URL(config.jwtJwksUrl));
  return async (token: string) => {
    const result = await jwtVerify(token, jwks, { issuer: config.jwtIssuer, audience: config.jwtAudience });
    return result.payload;
  };
}

function rolesFrom(payload: JWTPayload): string[] {
  const topLevel = Array.isArray(payload.roles) ? payload.roles.filter((role): role is string => typeof role === 'string') : [];
  const realm = payload.realm_access;
  const realmRoles = realm && typeof realm === 'object' && Array.isArray((realm as { roles?: unknown }).roles)
    ? ((realm as { roles: unknown[] }).roles.filter((role): role is string => typeof role === 'string'))
    : [];
  const groups = Array.isArray(payload.groups) ? payload.groups.filter((role): role is string => typeof role === 'string') : [];
  return [...new Set([...topLevel, ...realmRoles, ...groups])];
}

export function createUserAuthenticator(config: AppConfig) {
  const verify = createVerifier(config);
  return async function authenticateUser(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    if (config.authMode === 'development' && config.nodeEnv !== 'production') {
      request.vehicleUser = { subject: 'local-development-user', eligible: true };
      request.vehicleIdentity = { subject: 'local-development-user', issuer: 'development' };
      return;
    }
    const token = readBearer(request.headers.authorization);
    if (!token || !verify) throw new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Sign in to use vehicle lookup.');
    let payload: JWTPayload;
    try {
      payload = await verify(token);
    } catch {
      throw new ApiError(401, 'INVALID_ACCESS_TOKEN', 'Your sign-in has expired. Please sign in again.');
    }
    const eligible = payload[config.eligibilityClaim] === true;
    if (!eligible || typeof payload.sub !== 'string') {
      throw new ApiError(403, 'VEHICLE_LOOKUP_NOT_ALLOWED', 'This account is not eligible for vehicle lookup.');
    }
    request.vehicleUser = { subject: payload.sub, eligible };
    request.vehicleIdentity = { subject: payload.sub, issuer: config.jwtIssuer };
  };
}

export function createIdentityAuthenticator(config: AppConfig) {
  const verify = createVerifier(config);
  return async function authenticateIdentity(request: FastifyRequest): Promise<void> {
    if (config.authMode === 'development' && config.nodeEnv !== 'production') {
      request.vehicleIdentity = { subject: 'local-development-user', issuer: 'development' };
      return;
    }
    const token = readBearer(request.headers.authorization);
    if (!token || !verify) throw new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Sign in to manage your consent records.');
    let payload: JWTPayload;
    try { payload = await verify(token); }
    catch { throw new ApiError(401, 'INVALID_ACCESS_TOKEN', 'Your sign-in has expired. Please sign in again.'); }
    if (typeof payload.sub !== 'string' || !payload.sub) throw new ApiError(401, 'INVALID_ACCESS_TOKEN', 'Your sign-in has expired. Please sign in again.');
    request.vehicleIdentity = { subject: payload.sub, issuer: config.jwtIssuer };
  };
}

export function createAdminAuthenticator(config: AppConfig) {
  const verify = createVerifier(config);
  return async function authenticateAdmin(request: FastifyRequest): Promise<void> {
    const token = readBearer(request.headers.authorization);
    if (!token || !verify) throw new ApiError(401, 'ADMIN_AUTHENTICATION_REQUIRED', 'Administrator sign-in is required.');
    let payload: JWTPayload;
    try { payload = await verify(token); }
    catch { throw new ApiError(401, 'INVALID_ADMIN_TOKEN', 'Administrator sign-in has expired or is invalid.'); }
    if (typeof payload.sub !== 'string' || !payload.sub) throw new ApiError(401, 'INVALID_ADMIN_TOKEN', 'Administrator sign-in has expired or is invalid.');
    if (!rolesFrom(payload).includes(config.adminRole)) {
      throw new ApiError(403, 'ADMIN_ROLE_REQUIRED', 'This account does not have provider administration access.');
    }
  };
}
