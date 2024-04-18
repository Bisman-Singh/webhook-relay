import * as http from "http";
import * as https from "https";
import { URL } from "url";
import chalk from "chalk";
import { ForwardResult } from "./logger";

export interface ForwardOptions {
  maxRetries: number;
  baseDelay: number;
  timeout: number;
}

const DEFAULT_OPTIONS: ForwardOptions = {
  maxRetries: 3,
  baseDelay: 1000,
  timeout: 10000,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeRequest(
  targetUrl: string,
  body: string,
  headers: Record<string, string>,
  timeout: number
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(targetUrl);
    const isHttps = url.protocol === "https:";
    const transport = isHttps ? https : http;

    const options: http.RequestOptions = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body).toString(),
        "X-Forwarded-By": "webhook-relay",
      },
      timeout,
    };

    const req = transport.request(options, (res) => {
      let responseBody = "";
      res.on("data", (chunk) => {
        responseBody += chunk;
      });
      res.on("end", () => {
        resolve({ status: res.statusCode || 0, body: responseBody });
      });
    });

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error(`Request timed out after ${timeout}ms`));
    });

    req.write(body);
    req.end();
  });
}

export async function forwardWebhook(
  targetUrl: string,
  payload: unknown,
  headers: Record<string, string> = {},
  options: Partial<ForwardOptions> = {}
): Promise<ForwardResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const body = JSON.stringify(payload);

  const forwardHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (
      lower !== "host" &&
      lower !== "content-length" &&
      lower !== "connection" &&
      lower !== "transfer-encoding"
    ) {
      forwardHeaders[key] = value;
    }
  }

  let lastError: string | undefined;

  for (let attempt = 1; attempt <= opts.maxRetries; attempt++) {
    try {
      console.log(
        chalk.gray(`  [Forward] Attempt ${attempt}/${opts.maxRetries} -> ${targetUrl}`)
      );

      const response = await makeRequest(targetUrl, body, forwardHeaders, opts.timeout);

      if (response.status >= 200 && response.status < 300) {
        console.log(
          chalk.green(`  [Forward] Success (${response.status}) -> ${targetUrl}`)
        );
        return {
          target: targetUrl,
          status: response.status,
          success: true,
          attempts: attempt,
          timestamp: new Date().toISOString(),
        };
      }

      if (response.status >= 400 && response.status < 500) {
        console.log(
          chalk.yellow(
            `  [Forward] Client error (${response.status}), not retrying -> ${targetUrl}`
          )
        );
        return {
          target: targetUrl,
          status: response.status,
          success: false,
          attempts: attempt,
          error: `HTTP ${response.status}`,
          timestamp: new Date().toISOString(),
        };
      }

      lastError = `HTTP ${response.status}`;
      console.log(
        chalk.yellow(`  [Forward] Server error (${response.status}), will retry...`)
      );
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.log(chalk.yellow(`  [Forward] Error: ${lastError}, will retry...`));
    }

    if (attempt < opts.maxRetries) {
      const delay = opts.baseDelay * Math.pow(2, attempt - 1);
      console.log(chalk.gray(`  [Forward] Waiting ${delay}ms before retry...`));
      await sleep(delay);
    }
  }

  console.log(chalk.red(`  [Forward] Failed after ${opts.maxRetries} attempts -> ${targetUrl}`));

  return {
    target: targetUrl,
    status: null,
    success: false,
    attempts: opts.maxRetries,
    error: lastError,
    timestamp: new Date().toISOString(),
  };
}
