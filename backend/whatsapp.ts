// whatsapp.ts
import pkg from "whatsapp-web.js";
const { Client, LocalAuth } = pkg;
import { WebSocket } from "ws";
import QRCode from "qrcode";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { storage } from "./storage";

type WsMessage =
  | { type: "qr_code"; data: string; dataUrl?: string; raw?: boolean }
  | { type: "connection_status"; data: { connected: boolean; device: string | null } }
  | { type: "auth_error"; data: string }
  | {
      type: "message_status";
      data: { refId: string; status: "pending" | "delivered" | "failed"; error?: string };
    };

type Group = { id: string; name: string; participants?: string[] };

type SessionState = {
  client: any | null;
  initializing: boolean;
  qrCode: string | null;
  isConnected: boolean;
  connectedDevice: string | null;
  wsClients: Set<WebSocket>;
};

// Allowed DB status values (must match ENUM)
const STATUS = {
  PENDING: "pending" as const,
  DELIVERED: "delivered" as const,
  FAILED: "failed" as const,
};
type Status = typeof STATUS[keyof typeof STATUS];

function coerceStatus(s: string): Status {
  if (s === STATUS.PENDING || s === STATUS.DELIVERED || s === STATUS.FAILED) return s;
  return STATUS.FAILED;
}

export class WhatsAppService {
  private sessions = new Map<string, SessionState>();

  // ---------- helpers ----------
  private getOrCreateSession(sessionId: string): SessionState {
    let s = this.sessions.get(sessionId);
    if (!s) {
      s = {
        client: null,
        initializing: false,
        qrCode: null,
        isConnected: false,
        connectedDevice: null,
        wsClients: new Set<WebSocket>(),
      };
      this.sessions.set(sessionId, s);
    }
    return s;
  }

  private buildPuppeteerOptions() {
    const EXEC_PATH =
      process.env.CHROME_PATH ||
      process.env.PUPPETEER_EXECUTABLE_PATH ||
      process.env.CHROME_BIN ||
      undefined;

    const opts: any = {
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-accelerated-2d-canvas",
        "--no-first-run",
        "--no-zygote",
        "--disable-gpu",
      ],
    };
    if (EXEC_PATH) opts.executablePath = EXEC_PATH;
    return opts;
  }

  private authRoot() {
    return path.join(process.cwd(), ".wwebjs_auth");
  }
  private sessionAuthDir(sessionId: string) {
    return path.join(this.authRoot(), `session-${sessionId}`);
  }
  private async removeAuthDir(sessionId: string) {
    try {
      await fs.rm(this.sessionAuthDir(sessionId), { recursive: true, force: true });
    } catch {}
  }

  // ---------- client lifecycle ----------
  private initializeClient(sessionId: string, s: SessionState) {
    s.client = new Client({
      authStrategy: new LocalAuth({ clientId: sessionId }),
      puppeteer: this.buildPuppeteerOptions(),
    });

    s.client.on("qr", async (qr: string) => {
      try {
        const dataUrl = await QRCode.toDataURL(qr, {
          errorCorrectionLevel: "M",
          type: "image/png",
          margin: 2,
          width: 256,
        });
        const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
        s.qrCode = base64;
        this.broadcast(sessionId, { type: "qr_code", data: base64, dataUrl });
      } catch {
        s.qrCode = qr;
        this.broadcast(sessionId, { type: "qr_code", data: qr, raw: true });
      }
    });

    s.client.on("ready", () => {
      s.isConnected = true;
      s.qrCode = null;
      s.connectedDevice = s.client?.info?.pushname || "Device";
      this.broadcast(sessionId, {
        type: "connection_status",
        data: { connected: true, device: s.connectedDevice },
      });
    });

    s.client.on("disconnected", () => {
      s.isConnected = false;
      s.connectedDevice = null;
      s.qrCode = null;
      this.broadcast(sessionId, {
        type: "connection_status",
        data: { connected: false, device: null },
      });
    });

    s.client.on("auth_failure", () => {
      this.broadcast(sessionId, {
        type: "auth_error",
        data: "Authentication failed. Please try again.",
      });
    });
  }

  async initialize(sessionId: string, opts?: { freshAuth?: boolean }) {
    const s = this.getOrCreateSession(sessionId);

    if (opts?.freshAuth) {
      await this.removeAuthDir(sessionId);
    }

    if (!s.client) this.initializeClient(sessionId, s);
    if (s.initializing) return;

    s.initializing = true;
    try {
      await s.client.initialize();
    } catch (err) {
      console.error(`[${sessionId}] initialize error:`, err);
    } finally {
      s.initializing = false;
    }
  }

  private async safeDestroy(s: SessionState) {
    if (!s.client) return;
    try {
      if (typeof s.client.destroy === "function") {
        await s.client.destroy();
      }
    } catch {}
    s.client = null;
  }

  async disconnect(sessionId: string) {
    const s = this.getOrCreateSession(sessionId);
    try {
      if (s.client && typeof s.client.logout === "function") {
        await s.client.logout();
      }
    } catch {}
    await this.safeDestroy(s);
    s.isConnected = false;
    s.connectedDevice = null;
    s.qrCode = null;

    await this.removeAuthDir(sessionId);
    this.initialize(sessionId, { freshAuth: true });

    this.broadcast(sessionId, {
      type: "connection_status",
      data: { connected: false, device: null },
    });

    return { success: true };
  }

  getConnectionStatus(sessionId: string) {
    const s = this.getOrCreateSession(sessionId);
    return { connected: s.isConnected, device: s.connectedDevice, qrCode: s.qrCode };
  }

  addWebSocketClient(sessionId: string, ws: WebSocket) {
    const s = this.getOrCreateSession(sessionId);
    s.wsClients.add(ws);

    try {
      ws.send(
        JSON.stringify({
          type: "connection_status",
          data: { connected: s.isConnected, device: s.connectedDevice },
        } as WsMessage)
      );
      if (s.qrCode && !s.isConnected) {
        ws.send(JSON.stringify({ type: "qr_code", data: s.qrCode } as WsMessage));
      }
    } catch {}

    ws.on("close", () => s.wsClients.delete(ws));

    if (!s.client && !s.initializing) {
      this.initialize(sessionId);
    }
  }

  private broadcast(sessionId: string, message: WsMessage) {
    const s = this.getOrCreateSession(sessionId);
    const str = JSON.stringify(message);
    for (const ws of s.wsClients) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(str);
        } catch {}
      }
    }
  }

  // ---------- phone helpers ----------
  /** Ensure country code; do NOT include a leading '+'. */
  private normalize(raw: string): string {
    const cc = (process.env.DEFAULT_COUNTRY_CODE || "91").replace(/[^\d]/g, "");
    let digits = (raw || "").replace(/[^\d]/g, ""); // strip +, spaces, etc.
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (digits.length === 10) return cc + digits; // assume local → add CC
    return digits; // already includes CC (11–15 digits)
  }

  // ---------- storage helpers ----------
  private async createPendingRow(opts: {
    companyId: string;
    companyName: string;
    phone: string;
    message: string;
  }): Promise<string> {
    // Prefer storage to return id; else inject one
    const id = crypto.randomUUID();
    const res = await storage.createMessagingResult({
      id, // if your storage ignores this, it should return id instead
      companyId: opts.companyId,
      companyName: opts.companyName,
      phone: opts.phone,
      message: opts.message,
      status: STATUS.PENDING,
      errorMessage: null,
    });
    // if storage returned an id, use it
    const returnedId = (res && (res.id || res.insertId || res.insertedId)) as string | undefined;
    return returnedId || id;
  }

  private async markResult(
    id: string,
    status: Status,
    errorMessage?: string | null
  ): Promise<void> {
    const safeStatus = coerceStatus(status);
    const err =
      (errorMessage || null)?.toString().slice(0, 480) || null; // keep under VARCHAR(500)
    if (typeof (storage as any).updateMessagingResult === "function") {
      await (storage as any).updateMessagingResult(id, {
        status: safeStatus,
        errorMessage: err,
      });
    } else {
      // fallback: create a new row (not ideal, but backward compatible)
      await storage.createMessagingResult({
        companyId: "0",
        companyName: "System",
        phone: id, // traceable
        message: `Status update for ${id}`,
        status: safeStatus,
        errorMessage: err,
      });
    }
  }

  // ---------- messaging ----------
  async sendBulkMessages(
    sessionId: string,
    companyIds: string[],
    template: string,
    delayMs: number
  ) {
    const s = this.getOrCreateSession(sessionId);
    if (!s.client || !s.isConnected) throw new Error("WhatsApp is not connected");

    const companies = await storage.getCompanies();
    const selected = companies.filter((c: any) => companyIds.includes(String(c.id)));

    for (const c of selected) {
      const msg = (template || "").replace("{name}", c.name ?? "");
      const refId = await this.createPendingRow({
        companyId: String(c.id),
        companyName: c.name,
        phone: c.phone,
        message: msg,
      });

      this.broadcast(sessionId, {
        type: "message_status",
        data: { refId, status: STATUS.PENDING },
      });

      try {
        const normalized = this.normalize(c.phone); // 918340330243
        const numberId = await s.client.getNumberId(normalized);
        if (!numberId?._serialized) {
          throw new Error("Number not on WhatsApp or missing country code");
        }

        const chatId = numberId._serialized; // like 918340330243@c.us
        await s.client.sendMessage(chatId, msg);

        await this.markResult(refId, STATUS.DELIVERED, null);
        this.broadcast(sessionId, {
          type: "message_status",
          data: { refId, status: STATUS.DELIVERED },
        });
      } catch (err: any) {
        await this.markResult(refId, STATUS.FAILED, err?.message ?? "send error");
        this.broadcast(sessionId, {
          type: "message_status",
          data: {
            refId,
            status: STATUS.FAILED,
            error: err?.message ?? String(err),
          },
        });
      }

      if (delayMs && delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  // ---------- groups ----------
  async listGroups(sessionId: string): Promise<Group[]> {
    const s = this.getOrCreateSession(sessionId);
    if (!s.client) throw new Error("not initialized");
    const chats = await s.client.getChats();
    return chats
      .filter((c: any) => c.isGroup)
      .map((g: any) => ({ id: g.id._serialized, name: g.name }));
  }

  async createGroup(sessionId: string, name: string, members: string[]) {
    const s = this.getOrCreateSession(sessionId);
    if (!s.client) throw new Error("not initialized");
    const res = await s.client.createGroup(name, members);
    return { id: res.gid?._serialized ?? res.gid, name };
  }

  async renameGroup(sessionId: string, groupId: string, newName: string) {
    const s = this.getOrCreateSession(sessionId);
    if (!s.client) throw new Error("not initialized");
    const chat = await s.client.getChatById(groupId);
    await chat.setSubject(newName);
  }

  async deleteGroup(sessionId: string, groupId: string) {
    const s = this.getOrCreateSession(sessionId);
    if (!s.client) throw new Error("not initialized");
    const chat = await s.client.getChatById(groupId);
    await chat.leave();
  }

  async sendMessageToGroups(
    sessionId: string,
    groupIds: string[],
    message: string,
    delayMs: number
  ) {
    const s = this.getOrCreateSession(sessionId);
    if (!s.client || !s.isConnected) throw new Error("WhatsApp is not connected");

    for (const gid of groupIds) {
      const refId = await this.createPendingRow({
        companyId: "0",
        companyName: "Group",
        phone: gid,
        message,
      });

      try {
        await s.client.sendMessage(gid, message);
        await this.markResult(refId, STATUS.DELIVERED, null);
      } catch (err: any) {
        await this.markResult(refId, STATUS.FAILED, err?.message ?? "send error");
      }

      if (delayMs && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

export const whatsappService = new WhatsAppService();

(async () => {
  try {
    await whatsappService.initialize("default");
  } catch (e) {
    console.error("Auto-init failed:", e);
  }
})();
