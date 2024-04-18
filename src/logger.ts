import * as fs from "fs";
import * as path from "path";

export interface WebhookLogEntry {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  forwardedTo: string[];
  forwardResults: ForwardResult[];
}

export interface ForwardResult {
  target: string;
  status: number | null;
  success: boolean;
  attempts: number;
  error?: string;
  timestamp: string;
}

export class WebhookLogger {
  private logPath: string;

  constructor(logPath: string = "webhooks.log.json") {
    this.logPath = path.resolve(logPath);
    this.ensureLogFile();
  }

  private ensureLogFile(): void {
    if (!fs.existsSync(this.logPath)) {
      fs.writeFileSync(this.logPath, "[]", "utf-8");
    }
  }

  private readLog(): WebhookLogEntry[] {
    try {
      const raw = fs.readFileSync(this.logPath, "utf-8");
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  private writeLog(entries: WebhookLogEntry[]): void {
    fs.writeFileSync(this.logPath, JSON.stringify(entries, null, 2), "utf-8");
  }

  log(entry: WebhookLogEntry): void {
    const entries = this.readLog();
    entries.push(entry);
    this.writeLog(entries);
  }

  getAll(): WebhookLogEntry[] {
    return this.readLog();
  }

  getById(id: string): WebhookLogEntry | undefined {
    return this.readLog().find((e) => e.id === id);
  }

  clear(): void {
    this.writeLog([]);
  }
}
