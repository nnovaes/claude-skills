# TRMNL × WHOOP Plugin

Display your WHOOP recovery score, HRV, resting heart rate, sleep performance, and daily strain on your [TRMNL](https://usetrmnl.com) e-ink display — refreshed every 30 minutes.

```
┌─────────────────────────────────────────────────────────────┐
│  WHOOP · Jun 4                          John · 09:30 UTC    │
├──────────────┬──────────────────┬───────────────────────────┤
│  Recovery    │  Sleep           │  Strain                   │
│              │                  │                           │
│    ( 78 )    │  Performance 82% │  12.4                     │
│   [GREEN]    │  ████████░░      │  / 21   HIGH              │
│              │  Efficiency  89% │  ███████░░░░░░░           │
│  HRV  68 ms  │  ████████████░   │                           │
│  RHR  52 bpm │  Total   6.8h    │  Calories  502            │
│  SpO₂   98%  │  REM     2.0h    │  Sport     Running        │
│  Skin 93.6°F │  Deep    1.5h    │  Duration  55m            │
│              │  Cycles  4       │                           │
│              │  Need    8.1h    │                           │
└──────────────┴──────────────────┴───────────────────────────┘
```

## How It Works

TRMNL's cloud polls a [Cloudflare Worker](https://workers.cloudflare.com) (free tier) every 30 minutes. The Worker fetches your latest data from the WHOOP API and returns it as JSON. TRMNL renders it using a Liquid template on your e-ink display. **No persistent server required.**

## Prerequisites

- A [TRMNL device](https://usetrmnl.com)
- A WHOOP account (any membership level)
- A [Cloudflare account](https://cloudflare.com) (free tier is sufficient)
- [Node.js](https://nodejs.org) 18+ and npm

## Setup

### 1. Register a WHOOP Developer App

1. Go to [developer.whoop.com](https://developer.whoop.com) and sign in
2. Click **Create App**
3. Set **Redirect URI** to: `https://trmnl-whoop.<your-name>.workers.dev/callback`
   (you'll get the exact URL after deploying the Worker — you can update it)
4. Note your **Client ID** and **Client Secret**

### 2. Deploy the Cloudflare Worker

```bash
# Clone this repository
git clone https://github.com/nnovaes/claude-skills.git
cd claude-skills/trmnl-whoop/worker

# Install Wrangler (Cloudflare's CLI)
npm install

# Authenticate with Cloudflare
npx wrangler login

# Create a KV namespace for token storage
npx wrangler kv:namespace create STORE
# Copy the `id` from the output and paste it into wrangler.toml under [[kv_namespaces]]

# Set secrets (you'll be prompted to enter each value)
npx wrangler secret put WHOOP_CLIENT_ID
npx wrangler secret put WHOOP_CLIENT_SECRET
npx wrangler secret put API_KEY   # choose any random string, e.g. run: openssl rand -hex 16

# Deploy
npx wrangler deploy
```

Your Worker is now live at `https://trmnl-whoop.<your-cloudflare-subdomain>.workers.dev`.

### 3. Authenticate with WHOOP

1. Update your WHOOP app's redirect URI to your Worker's exact callback URL:
   `https://trmnl-whoop.<your-subdomain>.workers.dev/callback`
2. Visit `https://trmnl-whoop.<your-subdomain>.workers.dev/setup`
3. You'll be redirected to WHOOP — authorize the app
4. You'll land back on your Worker's home page showing **"Connected to WHOOP"**

### 4. Set Up the TRMNL Plugin

1. In your [TRMNL dashboard](https://usetrmnl.com), go to **Plugins → Add Plugin → Custom Plugin**
2. Choose **Polling** strategy
3. Set the **Polling URL** to your Worker data endpoint:
   ```
   https://trmnl-whoop.<your-subdomain>.workers.dev/data?key=YOUR_API_KEY
   ```
   (Replace `YOUR_API_KEY` with the `API_KEY` secret you set above)
4. Set **Refresh Frequency** to `30` minutes
5. Click the **Markup** tab and paste the contents of [`trmnl/templates/full.html`](trmnl/templates/full.html)
6. Save and assign the plugin to your device layout

Your TRMNL will show WHOOP data within 30 minutes, or click **Refresh Now** in the dashboard.

## Layouts

| Layout | File | Description |
|--------|------|-------------|
| Full (800×480) | [`trmnl/templates/full.html`](trmnl/templates/full.html) | Recovery + Sleep + Strain in 3 columns |
| Half | [`trmnl/templates/half.html`](trmnl/templates/half.html) | Recovery + Sleep only (2 columns) |

## Data Displayed

| Metric | Source | Notes |
|--------|--------|-------|
| Recovery score | WHOOP Recovery API | 0–100% |
| Recovery level | Computed | GREEN ≥67, YELLOW 34–66, RED <34 |
| HRV | WHOOP Recovery API | Milliseconds (RMSSD) |
| Resting heart rate | WHOOP Recovery API | BPM |
| SpO₂ | WHOOP Recovery API | Percentage |
| Skin temperature | WHOOP Recovery API | °F |
| Sleep performance | WHOOP Sleep API | Percentage |
| Sleep efficiency | WHOOP Sleep API | Percentage |
| Sleep duration | WHOOP Sleep API | Hours (total in bed) |
| REM / Deep sleep | WHOOP Sleep API | Hours |
| Sleep cycles | WHOOP Sleep API | Count |
| Sleep needed | WHOOP Sleep API | Hours (baseline + debt + strain) |
| Day strain | WHOOP Workout/Cycle API | 0–21 scale |
| Calories | WHOOP Workout/Cycle API | kcal |
| Workout sport + duration | WHOOP Workout API | Only if a workout was logged |

## Worker Endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /` | Status page — shows auth state and your data URL |
| `GET /setup` | Starts WHOOP OAuth flow |
| `GET /callback` | OAuth redirect handler (set as WHOOP redirect URI) |
| `GET /data?key=<API_KEY>` | **TRMNL polls this** — returns JSON merge variables |
| `GET /health` | Health check — returns `{"status":"ok"}` |

## Local Development

```bash
cd worker
npm install

# Test locally (uses --remote for KV access, or configure preview namespace)
npx wrangler dev --remote
```

Visit `http://localhost:8787` to test. OAuth callbacks will go to `localhost:8787/callback` — update your WHOOP app's redirect URI accordingly during local dev.

## Troubleshooting

**"Partial data" warning on display**
The WHOOP API returns `score_state: PENDING_SCORE` early in the morning before your cycle is scored. Data typically becomes available 1–2 hours after waking. Wait and the display will update on the next 30-minute poll.

**"Not authenticated" on Worker home page**
Visit `/setup` again to re-authorize. This is also needed if your WHOOP refresh token expires (~1 year).

**TRMNL shows no data / stale data**
1. Check `https://your-worker.workers.dev/health` — should return `{"status":"ok"}`
2. Check `https://your-worker.workers.dev/data?key=YOUR_KEY` — should return JSON
3. Verify the polling URL and API key match in your TRMNL plugin settings
4. Use TRMNL's "Refresh Now" button

**Worker deploy fails**
Make sure you replaced `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` in `wrangler.toml` with the actual ID from `wrangler kv:namespace create STORE`.

## Contributing

Issues and pull requests welcome. See [WHOOP Developer Docs](https://developer.whoop.com/api/) and [TRMNL Plugin Docs](https://docs.usetrmnl.com/go/plugin-marketplace/introduction) for reference.

## License

MIT
