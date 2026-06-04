const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer/v2";

const KV_KEY = "whoop_tokens";

export async function getTokens(store) {
  const raw = await store.get(KV_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveTokens(store, tokenResponse) {
  const tokens = {
    access_token: tokenResponse.access_token,
    refresh_token: tokenResponse.refresh_token,
    // 60-second safety margin baked in
    expires_at: Date.now() + tokenResponse.expires_in * 1000 - 60_000,
    scope: tokenResponse.scope,
  };
  await store.put(KV_KEY, JSON.stringify(tokens));
  return tokens;
}

export async function getValidToken(store, env) {
  const tokens = await getTokens(store);
  if (!tokens) throw new AuthError("Not authenticated. Visit /setup to connect WHOOP.");

  if (Date.now() >= tokens.expires_at) {
    return (await refreshTokens(store, env)).access_token;
  }
  return tokens.access_token;
}

export async function refreshTokens(store, env) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: (await getTokens(store)).refresh_token,
    client_id: env.WHOOP_CLIENT_ID,
    client_secret: env.WHOOP_CLIENT_SECRET,
  });

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new AuthError(`Token refresh failed (${res.status}): ${text}`);
  }

  return saveTokens(store, await res.json());
}

export async function exchangeCode(store, env, code, redirectUri) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: env.WHOOP_CLIENT_ID,
    client_secret: env.WHOOP_CLIENT_SECRET,
  });

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new AuthError(`Code exchange failed (${res.status}): ${text}`);
  }

  return saveTokens(store, await res.json());
}

export function buildAuthUrl(env, redirectUri, state) {
  const params = new URLSearchParams({
    client_id: env.WHOOP_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "offline read:recovery read:sleep read:workout read:profile",
    state,
  });
  return `${AUTH_URL}?${params}`;
}

export async function fetchWhoop(path, accessToken) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) throw new AuthError("WHOOP token invalid or expired.");
  if (!res.ok) throw new ApiError(`WHOOP ${path} returned ${res.status}`);

  return res.json();
}

export async function fetchAllData(accessToken) {
  const [recovery, sleep, workout, cycle, profile] = await Promise.allSettled([
    fetchWhoop("/recovery?limit=1", accessToken),
    fetchWhoop("/sleep?limit=1", accessToken),
    fetchWhoop("/workout?limit=1", accessToken),
    fetchWhoop("/cycle?limit=1", accessToken),
    fetchWhoop("/user/profile/basic", accessToken),
  ]);

  return {
    recovery: settled(recovery),
    sleep: settled(sleep),
    workout: settled(workout),
    cycle: settled(cycle),
    profile: settled(profile),
  };
}

function settled(result) {
  return result.status === "fulfilled" ? result.value : null;
}

export class AuthError extends Error {}
export class ApiError extends Error {}
