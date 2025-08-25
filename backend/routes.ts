// File: src/routes.ts
import type { Express } from "express";
import { type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import * as storage from "./storage";
import { whatsappService } from "./whatsapp";
import { insertCompanySchema, bulkMessageSchema } from "./shared/schema";

let wss: WebSocketServer | null = null;

function getSessionId(req: any): string {
  return (
    (req.query.sessionId as string) ||
    req.headers["x-session-id"]?.toString() ||
    "default"
  );
}

function initializeWebSocketServer(httpServer: Server) {
  if (wss) return;

  wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
  });

  wss.on("connection", (ws: WebSocket, req) => {
    const url = new URL(req.url ?? "", `http://${req.headers.host}`);
    const sessionId = url.searchParams.get("sessionId") || "default";

    console.log(`WebSocket client connected for session: ${sessionId}`);
    whatsappService.addWebSocketClient(sessionId, ws);

    ws.on("close", () => {
      console.log(`WebSocket client disconnected for session: ${sessionId}`);
    });
  });
}

export function setupRoutes(app: Express, httpServer: Server): void {
  initializeWebSocketServer(httpServer);

  // ---------- Companies ----------
  app.get("/api/companies", async (_req, res) => {
    try {
      const companies = await storage.getCompanies();
      res.json(companies);
    } catch {
      res.status(500).json({ message: "Failed to fetch companies" });
    }
  });

  app.post("/api/companies", async (req, res) => {
    try {
      const data = insertCompanySchema.parse(req.body);
      const company = await storage.createCompany(data);
      res.json(company);
    } catch {
      res.status(400).json({ message: "Invalid company data" });
    }
  });

  app.put("/api/companies/:id", async (req, res) => {
    try {
      const data = insertCompanySchema.partial().parse(req.body);
      const company = await storage.updateCompany(req.params.id, data);
      if (!company) return res.status(404).json({ message: "Company not found" });
      res.json(company);
    } catch {
      res.status(400).json({ message: "Invalid company data" });
    }
  });

  app.delete("/api/companies/:id", async (req, res) => {
    try {
      const deleted = await storage.deleteCompany(req.params.id);
      if (!deleted) return res.status(404).json({ message: "Company not found" });
      res.json({ message: "Company deleted successfully" });
    } catch {
      res.status(500).json({ message: "Failed to delete company" });
    }
  });

  // ---------- DB Groups (EMAIL_GROUPS) ----------
  // List all groups
  app.get("/api/db-groups", async (_req, res) => {
    try {
      const groups = await storage.getDbGroups();
      res.json(groups);
    } catch {
      res.status(500).json({ message: "Failed to fetch groups" });
    }
  });

  // Create group (only name required)
  app.post("/api/db-groups", async (req, res) => {
    try {
      const name = String(req.body.name || "").trim();
      if (!name) return res.status(400).json({ message: "Group name is required" });
      const group = await storage.createDbGroup(name);
      res.json(group);
    } catch {
      res.status(500).json({ message: "Failed to create group" });
    }
  });

  // Get members of a group
  app.get("/api/db-groups/:idOrName/members", async (req, res) => {
    try {
      const g = await storage.findDbGroup(req.params.idOrName);
      if (!g) return res.status(404).json({ message: "Group not found" });
      const members = await storage.getGroupMembers(g.groupId);
      res.json(members);
    } catch {
      res.status(500).json({ message: "Failed to fetch members" });
    }
  });

  // Add many members to a group
  // body: { members: [{ phone, name?, email?, description? }, ...] }
  app.post("/api/db-groups/:idOrName/members", async (req, res) => {
    try {
      const g = await storage.findDbGroup(req.params.idOrName);
      if (!g) return res.status(404).json({ message: "Group not found" });
      const members = Array.isArray(req.body?.members) ? req.body.members : [];
      await storage.addMembersToGroup(g.groupId, members);
      const updated = await storage.getGroupMembers(g.groupId);
      res.json(updated);
    } catch (e) {
      res.status(400).json({ message: "Failed to add members" });
    }
  });

  // Remove a member from a group
  app.delete("/api/db-groups/:idOrName/members/:companyId", async (req, res) => {
    try {
      const g = await storage.findDbGroup(req.params.idOrName);
      if (!g) return res.status(404).json({ message: "Group not found" });
      await storage.removeMemberFromGroup(g.groupId, Number(req.params.companyId));
      res.json({ message: "Member removed" });
    } catch {
      res.status(500).json({ message: "Failed to remove member" });
    }
  });

  // Optional: delete a group (keeps members but unlinks them)
  app.delete("/api/db-groups/:idOrName", async (req, res) => {
    try {
      const g = await storage.findDbGroup(req.params.idOrName);
      if (!g) return res.status(404).json({ message: "Group not found" });

      // Unlink members
      const members = await storage.getGroupMembers(g.groupId);
      await Promise.all(
        members.map((m) => storage.linkCompanyToGroup(Number(m.id), null))
      );

      // Remove row
      await (await import("./db")).pool.query(
        "DELETE FROM EMAIL_GROUPS WHERE GROUP_ID = ?",
        [g.groupId]
      );

      res.json({ message: "Group deleted" });
    } catch {
      res.status(500).json({ message: "Failed to delete group" });
    }
  });

  // ---------- WhatsApp connection ----------
  app.get("/api/whatsapp/status", (req, res) => {
    const sessionId = getSessionId(req);
    res.json(whatsappService.getConnectionStatus(sessionId));
  });

  app.post("/api/whatsapp/disconnect", async (req, res) => {
    try {
      const sessionId = getSessionId(req);
      await whatsappService.disconnect(sessionId); // this now re-inits to produce a fresh QR
      res.json({ message: "Disconnected successfully" });
    } catch {
      res.status(500).json({ message: "Failed to disconnect" });
    }
  });

  // Bulk send to companies or db-groups
  app.post("/api/whatsapp/send-bulk", async (req, res) => {
    try {
      const sessionId = getSessionId(req);
      const payload = bulkMessageSchema.parse(req.body);

      if (payload.companyIds?.length) {
        whatsappService.sendBulkMessages(
          sessionId,
          payload.companyIds,
          payload.message,
          payload.delay
        );
      } else if (payload.groupIds?.length) {
        // groupIds are DB group IDs or names. Resolve to member phone list:
        for (const gid of payload.groupIds) {
          const g = await storage.findDbGroup(gid);
          if (!g) continue;
          const members = await storage.getGroupMembers(g.groupId);
          // send to this group's member company IDs
          await whatsappService.sendBulkMessages(
            sessionId,
            members.map((m) => m.id),
            payload.message,
            payload.delay
          );
        }
      }

      res.json({ message: "Bulk messaging started" });
    } catch {
      res.status(400).json({ message: "Invalid bulk message data" });
    }
  });

  // ---------- Messaging Results ----------
  app.get("/api/messaging-results", async (_req, res) => {
    try {
      const results = await storage.getMessagingResults();
      res.json(results);
    } catch {
      res.status(500).json({ message: "Failed to fetch messaging results" });
    }
  });

  app.delete("/api/messaging-results", async (_req, res) => {
    try {
      await storage.clearMessagingResults();
      res.json({ message: "Messaging results deleted" });
    } catch {
      res.status(500).json({ message: "Failed to delete messaging results" });
    }
  });
}
