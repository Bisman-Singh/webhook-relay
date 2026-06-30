# webhook-relay

An HTTP server that receives webhooks, logs all payloads, and forwards them to configurable target URLs with retry logic.

## Features

- Receives webhooks on `/incoming/:id` routes
- Logs all payloads to a local JSON file
- Forwards payloads to configurable target URLs
- Retry logic with exponential backoff (3 attempts by default)
- Configurable via `relay.config.json`
- Health check endpoint at `/health`
- View logs at `/logs`
- No external HTTP framework dependencies (uses Node.js built-in `http`)

## Installation

```bash
npm install
npm run build
```

## Configuration

Create a `relay.config.json` file:

```json
{
  "port": 3000,
  "logFile": "webhooks.log.json",
  "routes": {
    "github": {
      "targets": [
        "http://localhost:4000/hooks/github",
        "http://localhost:5000/api/webhooks"
      ],
      "retry": {
        "maxRetries": 3,
        "baseDelay": 1000,
        "timeout": 10000
      }
    },
    "payments": {
      "targets": [
        "http://localhost:4000/hooks/payments"
      ]
    }
  }
}
```

## Usage

```bash
# Start with default config
npx webhook-relay

# Specify config file and port
npx webhook-relay --config my-config.json --port 8080
```

### Sending a test webhook

```bash
curl -X POST http://localhost:3000/incoming/github \
  -H "Content-Type: application/json" \
  -d '{"event": "push", "ref": "refs/heads/main"}'
```

### Viewing logs

```bash
curl http://localhost:3000/logs
```

## Endpoints

| Method | Path              | Description               |
|--------|-------------------|---------------------------|
| POST   | `/incoming/:id`   | Receive a webhook         |
| GET    | `/health`         | Health check              |
| GET    | `/logs`           | View all logged webhooks  |



<sub><sup>Originally developed and tested locally during learning. Later organized and pushed to GitHub for portfolio visibility.</sup></sub>
