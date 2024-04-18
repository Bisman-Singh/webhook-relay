#!/usr/bin/env node

import * as fs from "fs";
import * as path from "path";
import chalk from "chalk";
import { createServer, RelayConfig } from "./server";

function printUsage(): void {
  console.log(`
${chalk.bold("webhook-relay")} - Receive, log, and forward webhooks

${chalk.bold("Usage:")}
  webhook-relay [options]

${chalk.bold("Options:")}
  --config <path>   Path to config file (default: relay.config.json)
  --port <number>   Override port from config
  --help            Show this help message

${chalk.bold("Endpoints:")}
  POST /incoming/:id   Receive a webhook on route :id
  GET  /health         Health check
  GET  /logs           View all logged webhooks
`);
}

function loadConfig(configPath: string): RelayConfig {
  const absolutePath = path.resolve(configPath);

  if (!fs.existsSync(absolutePath)) {
    console.log(chalk.yellow(`  Config file not found: ${absolutePath}`));
    console.log(chalk.yellow("  Using default configuration.\n"));

    return {
      port: 3000,
      logFile: "webhooks.log.json",
      routes: {
        default: {
          targets: [],
          retry: { maxRetries: 3, baseDelay: 1000, timeout: 10000 },
        },
      },
    };
  }

  const raw = fs.readFileSync(absolutePath, "utf-8");

  try {
    const config = JSON.parse(raw) as RelayConfig;

    if (!config.port) config.port = 3000;
    if (!config.logFile) config.logFile = "webhooks.log.json";
    if (!config.routes) config.routes = {};

    return config;
  } catch (err) {
    throw new Error(
      `Invalid JSON in config file: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

function main(): void {
  const args = process.argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    printUsage();
    process.exit(0);
  }

  let configPath = "relay.config.json";
  let portOverride: number | null = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--config" && args[i + 1]) {
      configPath = args[i + 1];
      i++;
    } else if (args[i] === "--port" && args[i + 1]) {
      portOverride = parseInt(args[i + 1], 10);
      i++;
    }
  }

  console.log(chalk.bold("\n  Webhook Relay Server\n"));

  try {
    const config = loadConfig(configPath);

    if (portOverride) {
      config.port = portOverride;
    }

    const routeCount = Object.keys(config.routes).length;
    console.log(chalk.gray(`  Config: ${path.resolve(configPath)}`));
    console.log(chalk.gray(`  Log:    ${path.resolve(config.logFile)}`));
    console.log(chalk.gray(`  Routes: ${routeCount} configured\n`));

    for (const [id, route] of Object.entries(config.routes)) {
      console.log(chalk.gray(`  Route "${id}" -> ${route.targets.length} target(s)`));
      for (const target of route.targets) {
        console.log(chalk.gray(`    - ${target}`));
      }
    }

    const server = createServer(config);

    server.listen(config.port, () => {
      console.log(
        chalk.green(`\n  Server listening on http://localhost:${config.port}\n`)
      );
      console.log(
        chalk.cyan(
          `  Send webhooks to: http://localhost:${config.port}/incoming/<route-id>\n`
        )
      );
    });

    process.on("SIGINT", () => {
      console.log(chalk.yellow("\n  Shutting down...\n"));
      server.close();
      process.exit(0);
    });

    process.on("SIGTERM", () => {
      server.close();
      process.exit(0);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(chalk.red(`\n  Error: ${message}\n`));
    process.exit(1);
  }
}

main();
