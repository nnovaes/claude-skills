import {
  buildAuthUrl,
  exchangeCode,
  getTokens,
  getValidToken,
  fetchAllData,
  AuthError,
  ApiError,
} from "./whoop.js";
import { buildMergeVariables } from "./transform.js";

function workerBaseUrl(request) {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

function htmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function handleSetup(request, env) {
  const state = crypto.randomUUID();
  const redirectUri = `${workerBaseUrl(request)}/callback`;
  const authUrl = buildAuthUrl(env, redirectUri, state);

  // Store state in KV briefly (10 min TTL) for CSRF check
  await env.STORE.put("oauth_state", state, { expirationTtl: 600 });

  return Response.redirect(authUrl, 302);
}

async function handleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return htmlResponse(`<h2>Authorization denied</h2><p>${error}</p><a href="/">Back</a>`, 400);
  }

  if (!code) {
    return htmlResponse("<h2>Missing code</h2><a href='/setup'>Try again</a>", 400);
  }

  const savedState = await env.STORE.get("oauth_state");
  if (state !== savedState) {
    return htmlResponse("<h2>Invalid state (possible CSRF)</h2><a href='/setup'>Try again</a>", 403);
  }

  await env.STORE.delete("oauth_state");

  try {
    const redirectUri = `${workerBaseUrl(request)}/callback`;
    await exchangeCode(env.STORE, env, code, redirectUri);
    return Response.redirect(`${workerBaseUrl(request)}/`, 302);
  } catch (e) {
    return htmlResponse(`<h2>Authentication failed</h2><p>${e.message}</p><a href='/setup'>Retry</a>`, 500);
  }
}

async function handleData(request, env) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key");

  if (!env.API_KEY || key !== env.API_KEY) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  try {
    const accessToken = await getValidToken(env.STORE, env);
    const raw = await fetchAllData(accessToken);
    const mergeVariables = buildMergeVariables(raw);
    return jsonResponse(mergeVariables);
  } catch (e) {
    if (e instanceof AuthError) {
      return jsonResponse({ error: e.message, setup_url: `${workerBaseUrl(request)}/setup` }, 401);
    }
    if (e instanceof ApiError) {
      return jsonResponse({ error: e.message }, 502);
    }
    return jsonResponse({ error: "Internal error", detail: e.message }, 500);
  }
}

async function handleIndex(request, env) {
  const tokens = await getTokens(env.STORE);
  const isAuthed = !!tokens;
  const baseUrl = workerBaseUrl(request);

  const status = isAuthed
    ? `<p style="color:green">✓ Connected to WHOOP</p>`
    : `<p style="color:red">✗ Not connected — <a href="/setup">Connect WHOOP</a></p>`;

  const dataUrl = `${baseUrl}/data?key=YOUR_API_KEY`;

  return htmlResponse(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>TRMNL × WHOOP</title>
<style>body{font-family:system-ui,sans-serif;max-width:600px;margin:40px auto;padding:0 20px}
code{background:#f4f4f4;padding:2px 6px;border-radius:3px}</style>
</head>
<body>
<h1>TRMNL × WHOOP Plugin</h1>
${status}
<hr>
<h2>TRMNL Polling URL</h2>
<p>Set this as your plugin's polling URL (replace <code>YOUR_API_KEY</code>):</p>
<code>${dataUrl}</code>
<hr>
<h2>Actions</h2>
<ul>
  <li><a href="/setup">Re-authenticate with WHOOP</a></li>
  <li><a href="/health">Health check</a></li>
  ${isAuthed ? `<li><a href="/data?key=${env.API_KEY ?? "YOUR_API_KEY"}">Preview data JSON</a></li>` : ""}
</ul>
</body>
</html>`);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    switch (url.pathname) {
      case "/":
        return handleIndex(request, env);
      case "/setup":
        return handleSetup(request, env);
      case "/callback":
        return handleCallback(request, env);
      case "/data":
        return handleData(request, env);
      case "/health":
        return jsonResponse({ status: "ok", version: "1.0.0" });
      default:
        return jsonResponse({ error: "Not found" }, 404);
    }
  },
};
