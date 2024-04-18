import * as http from "http";
import * as crypto from "crypto";
import chalk from "chalk";
import { WebhookLogger, WebhookLogEntry } from "./logger";
import { forwardWebhook, ForwardOptions } from "./forwarder";

export interface RelayConfig {
  port: number;
  logFile: string;
  routes: Record<string, RouteConfig>;
}

export interface RouteConfig {
  targets: string[];
  retry?: Partial<ForwardOptions>;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

export function createServer(config: RelayConfig): http.Server {
  const logger = new WebhookLogger(config.logFile);

  const server = http.createServer(async (req, res) => {
    const url = req.url || "/";
    const method = req.method || "GET";

    console.log(chalk.bold(`\n  [${new Date().toISOString()}] ${method} ${url}`));

    if (url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", uptime: process.uptime() }));
      return;
    }

    if (url === "/logs" && method === "GET") {
      const logs = logger.getAll();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(logs, null, 2));
      return;
    }

    const incomingMatch = url.match(/^\/incoming\/([a-zA-Z0-9_-]+)\/?$/);
    if (!incomingMatch) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found. Use /incoming/:id" }));
      return;
    }

    const routeId = incomingMatch[1];
    const route = config.routes[routeId];

    if (!route) {
      console.log(chalk.yellow(`  [Relay] No route configured for ID: ${routeId}`));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          received: true,
          warning: `No forwarding targets configured for route "${routeId}"`,
        })
      );
    }

    const rawBody = await readBody(req);
    let parsedBody: unknown;

    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      parsedBody = rawBody;
    }

    const webhookId = crypto.randomUUID();
    const headers: Record<string, string | string[] | undefined> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      headers[key] = value;
    }

    console.log(chalk.cyan(`  [Relay] Received webhook ${webhookId} on route "${routeId}"`));

    const targets = route?.targets || [];
    const retryOptions = route?.retry || {};

    const headerStrings: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headerStrings[key] = value;
      }
    }

    const forwardResults = await Promise.all(
      targets.map((target) =>
        forwardWebhook(target, parsedBody, headerStrings, retryOptions)
      )
    );

    const logEntry: WebhookLogEntry = {
      id: webhookId,
      timestamp: new Date().toISOString(),
      method,
      path: url,
      headers,
      body: parsedBody,
      forwardedTo: targets,
      forwardResults,
    };

    logger.log(logEntry);

    const successCount = forwardResults.filter((r) => r.success).length;
    console.log(
      chalk.gray(
        `  [Relay] Forwarded to ${successCount}/${targets.length} targets`
      )
    );

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: webhookId,
        received: true,
        forwarded: {
          total: targets.length,
          success: successCount,
          failed: targets.length - successCount,
        },
      })
    );
  });

  return server;
}
