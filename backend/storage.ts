// File: src/storage.ts
import {
  type Company,
  type InsertCompany,
  type MessagingResult,
  type InsertMessagingResult,
  type DbGroup,
} from "./shared/schema";
import { randomUUID } from "crypto";
import { pool } from "./db";

/* -------------------------------------------------------
   Status normalization helpers (DB-safe write + UI-normal read)
------------------------------------------------------- */

type StatusNorm = "pending" | "delivered" | "failed";
const NORM_SET: StatusNorm[] = ["pending", "delivered", "failed"];

type StatusMeta =
  | { isEnum: true; allowed: string[] }
  | { isEnum: false; varcharLen: number }
  | { isUnknown: true };

let cachedStatusMeta: StatusMeta | null = null;

async function getStatusMeta(): Promise<StatusMeta> {
  if (cachedStatusMeta) return cachedStatusMeta;

  try {
    const [rows] = await pool.query<any[]>(
      "SHOW COLUMNS FROM EMAIL_MESSAGING_RESULTS LIKE 'STATUS'"
    );
    const row = rows?.[0];
    const type = (row?.Type as string | undefined)?.toLowerCase() || "";

    if (type.startsWith("enum(")) {
      const allowed = type
        .slice(5, -1) // remove enum( … )
        .split(",")
        .map((s) => s.trim().replace(/^'/, "").replace(/'$/, ""));

      cachedStatusMeta = { isEnum: true, allowed };
    } else if (type.startsWith("varchar(")) {
      const m = type.match(/^varchar\((\d+)\)/);
      const len = m ? parseInt(m[1], 10) : 255;
      cachedStatusMeta = { isEnum: false, varcharLen: len };
    } else {
      // fallback (e.g., TEXT, CHAR, etc.)
      cachedStatusMeta = { isUnknown: true };
    }
  } catch {
    cachedStatusMeta = { isUnknown: true };
  }
  return cachedStatusMeta!;
}

/** Map normalized UI status -> a DB-safe string that won't be rejected/truncated */
async function toDbStatus(norm: StatusNorm): Promise<string> {
  const meta = await getStatusMeta();

  // exact values we prefer to store
  const prefer = { delivered: "delivered", pending: "pending", failed: "failed" }[
    norm
  ];

  if ("isEnum" in meta && meta.isEnum) {
    // if enum supports our preferred value, use it
    if (meta.allowed.includes(prefer)) return prefer;

    // else fall back to any close alias present in enum
    const enumLower = meta.allowed.map((v) => v.toLowerCase());
    if (norm === "delivered") {
      const idx = enumLower.indexOf("sent");
      if (idx >= 0) return meta.allowed[idx];
      const okIdx = enumLower.indexOf("ok");
      if (okIdx >= 0) return meta.allowed[okIdx];
    }
    if (norm === "pending") {
      const idx = enumLower.indexOf("pending");
      if (idx >= 0) return meta.allowed[idx];
      const pIdx = enumLower.indexOf("pend");
      if (pIdx >= 0) return meta.allowed[pIdx];
    }
    if (norm === "failed") {
      const idx = enumLower.indexOf("failed");
      if (idx >= 0) return meta.allowed[idx];
      const fIdx = enumLower.indexOf("fail");
      if (fIdx >= 0) return meta.allowed[fIdx];
      const eIdx = enumLower.indexOf("error");
      if (eIdx >= 0) return meta.allowed[eIdx];
    }
    // last resort: first allowed
    return meta.allowed[0] ?? "failed";
  }

  if ("isEnum" in meta && meta.isEnum === false) {
    // varchar length guard
    const L = meta.varcharLen;
    if (prefer.length <= L) return prefer;

    // short aliases
    const short = { delivered: "sent", pending: "pend", failed: "fail" }[norm];
    if (short.length <= L) return short;

    // 1-letter fallback
    const ultra = { delivered: "d", pending: "p", failed: "f" }[norm];
    return ultra.slice(0, Math.max(1, L));
  }

  // unknown -> just send preferred
  return prefer;
}

/** Map DB value -> normalized UI value */
function fromDbStatus(raw: any): StatusNorm {
  const v = String(raw ?? "").toLowerCase();

  if (NORM_SET.includes(v as StatusNorm)) return v as StatusNorm;

  // common synonyms / abbreviations
  if (["sent", "ok", "success", "s", "d"].includes(v)) return "delivered";
  if (["pend", "p", "inprogress", "processing"].includes(v)) return "pending";
  if (["fail", "error", "err", "f"].includes(v)) return "failed";

  // if empty/unknown, treat as failed for UI purposes
  return "failed";
}

/* -------------------------------------------------------
   Row mappers
------------------------------------------------------- */

function mapCompany(row: any): Company {
  return {
    id: String(row.E_ID),
    name: row.NAME,
    phone: row.PHONE,
    email: row.EMAIL || null,
    description: row.DESCRIPTION || null,
    createdAt: row.INSRT_DTM,
  };
}

function mapResult(row: any): MessagingResult {
  return {
    id: row.ID,
    companyId: row.COMPANYID != null ? String(row.COMPANYID) : "",
    companyName: row.COMPANYNAME,
    phone: row.PHONE,
    message: row.MESSAGE,
    status: fromDbStatus(row.STATUS),
    errorMessage: row.ERRORMESSAGE || null,
    timestamp: row.TIMESTAMP,
  };
}

function mapGroup(row: any): DbGroup {
  return {
    groupId: row.GROUP_ID,
    groupName: row.GROUP_NAME,
    status: row.STATUS,
  };
}

/* -------------------------------------------------------
   Companies (members)
------------------------------------------------------- */

export async function getCompanies(): Promise<Company[]> {
  const [rows] = await pool.query(
    "SELECT E_ID, NAME, PHONE, EMAIL, DESCRIPTION, INSRT_DTM FROM EMAIL_CAMPAIGNING_LIST ORDER BY INSRT_DTM DESC"
  );
  return (rows as any[]).map(mapCompany);
}

export async function getCompany(id: string): Promise<Company | undefined> {
  const [rows] = await pool.query(
    "SELECT E_ID, NAME, PHONE, EMAIL, DESCRIPTION, INSRT_DTM FROM EMAIL_CAMPAIGNING_LIST WHERE E_ID = ?",
    [id]
  );
  const row = (rows as any[])[0];
  return row ? mapCompany(row) : undefined;
}

export async function createCompany(
  insertCompany: InsertCompany
): Promise<Company> {
  const { name, phone, email, description } = insertCompany;
  const [result] = await pool.query(
    `INSERT INTO EMAIL_CAMPAIGNING_LIST
     (NAME, PHONE, EMAIL, DESCRIPTION, USERID, FIRMID, VEND_ID, WATSAPP, STATUS)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, phone, email || null, description || null, 1, 1, 1, phone, "Active"]
  );
  const insertId = (result as any).insertId;
  return (await getCompany(String(insertId)))!;
}

export async function updateCompany(
  id: string,
  updateData: Partial<InsertCompany>
): Promise<Company | undefined> {
  await pool.query("UPDATE EMAIL_CAMPAIGNING_LIST SET ? WHERE E_ID = ?", [
    updateData,
    id,
  ]);
  return await getCompany(id);
}

export async function deleteCompany(id: string): Promise<boolean> {
  const [result] = await pool.query(
    "DELETE FROM EMAIL_CAMPAIGNING_LIST WHERE E_ID = ?",
    [id]
  );
  return (result as any).affectedRows > 0;
}

/** Attach/detach a member to a DB group (by GROUP_ID) */
export async function linkCompanyToGroup(
  companyId: number,
  groupId: number | null
): Promise<void> {
  await pool.query(
    "UPDATE EMAIL_CAMPAIGNING_LIST SET GROUP_ID = ? WHERE E_ID = ?",
    [groupId, companyId]
  );
}

/* -------------------------------------------------------
   Messaging results
------------------------------------------------------- */

export async function getMessagingResults(): Promise<MessagingResult[]> {
  const [rows] = await pool.query(
    "SELECT * FROM EMAIL_MESSAGING_RESULTS ORDER BY TIMESTAMP DESC"
  );
  return (rows as any[]).map(mapResult);
}

export async function createMessagingResult(
  insertResult: InsertMessagingResult
): Promise<MessagingResult> {
  const id = randomUUID();

  // normalize input to our three statuses
  const input = (insertResult.status || "failed").toLowerCase() as StatusNorm;
  const normalized: StatusNorm = NORM_SET.includes(input)
    ? input
    : "failed";

  // choose a DB-safe status string based on column definition
  const statusDb = await toDbStatus(normalized);

  const companyIdDb =
    insertResult.companyId === undefined ||
    insertResult.companyId === null ||
    isNaN(Number(insertResult.companyId))
      ? null
      : Number(insertResult.companyId);

  await pool.query(
    `INSERT INTO EMAIL_MESSAGING_RESULTS
       (ID, COMPANYID, COMPANYNAME, PHONE, MESSAGE, STATUS, ERRORMESSAGE)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      companyIdDb,
      insertResult.companyName,
      insertResult.phone,
      insertResult.message,
      statusDb,
      insertResult.errorMessage || null,
    ]
  );

  const [rows] = await pool.query(
    "SELECT * FROM EMAIL_MESSAGING_RESULTS WHERE ID = ?",
    [id]
  );
  return mapResult((rows as any)[0]);
}

export async function clearMessagingResults(): Promise<void> {
  await pool.query("DELETE FROM EMAIL_MESSAGING_RESULTS");
}

/* -------------------------------------------------------
   Groups (EMAIL_GROUPS)
------------------------------------------------------- */

export async function getDbGroups(): Promise<DbGroup[]> {
  const [rows] = await pool.query(
    "SELECT GROUP_ID, GROUP_NAME, STATUS FROM EMAIL_GROUPS ORDER BY GROUP_ID DESC"
  );
  return (rows as any[]).map(mapGroup);
}

export async function createDbGroup(groupName: string): Promise<DbGroup> {
  const [ins] = await pool.query(
    "INSERT INTO EMAIL_GROUPS (GROUP_NAME, STATUS) VALUES (?, ?)",
    [groupName, "Active"]
  );
  const id = (ins as any).insertId;
  const [rows] = await pool.query(
    "SELECT GROUP_ID, GROUP_NAME, STATUS FROM EMAIL_GROUPS WHERE GROUP_ID = ?",
    [id]
  );
  return mapGroup((rows as any)[0]);
}

export async function findDbGroup(
  idOrName: string
): Promise<DbGroup | undefined> {
  const n = Number(idOrName);
  if (Number.isFinite(n)) {
    const [rows] = await pool.query(
      "SELECT GROUP_ID, GROUP_NAME, STATUS FROM EMAIL_GROUPS WHERE GROUP_ID = ?",
      [n]
    );
    const row = (rows as any[])[0];
    return row ? mapGroup(row) : undefined;
  } else {
    const [rows] = await pool.query(
      "SELECT GROUP_ID, GROUP_NAME, STATUS FROM EMAIL_GROUPS WHERE GROUP_NAME = ?",
      [idOrName]
    );
    const row = (rows as any[])[0];
    return row ? mapGroup(row) : undefined;
  }
}

/** Members of a DB group (companies with GROUP_ID = ?) */
export async function getGroupMembers(groupId: number): Promise<Company[]> {
  const [rows] = await pool.query(
    `SELECT E_ID, NAME, PHONE, EMAIL, DESCRIPTION, INSRT_DTM
       FROM EMAIL_CAMPAIGNING_LIST
      WHERE GROUP_ID = ?
      ORDER BY INSRT_DTM DESC`,
    [groupId]
  );
  return (rows as any[]).map(mapCompany);
}

export async function addMembersToGroup(
  groupId: number,
  members: Array<{
    name?: string;
    phone: string;
    email?: string | null;
    description?: string | null;
  }>
): Promise<void> {
  for (const m of members) {
    // try to find existing by phone
    const [rows] = await pool.query(
      "SELECT E_ID FROM EMAIL_CAMPAIGNING_LIST WHERE PHONE = ? LIMIT 1",
      [m.phone]
    );
    const existing = (rows as any[])[0];
    if (existing) {
      await linkCompanyToGroup(existing.E_ID, groupId);
    } else {
      await pool.query(
        `INSERT INTO EMAIL_CAMPAIGNING_LIST
           (NAME, PHONE, EMAIL, DESCRIPTION, USERID, FIRMID, VEND_ID, WATSAPP, STATUS, GROUP_ID)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          m.name || m.phone,
          m.phone,
          m.email || null,
          m.description || null,
          1,
          1,
          1,
          m.phone,
          "Active",
          groupId,
        ]
      );
    }
  }
}

export async function removeMemberFromGroup(
  groupId: number,
  companyId: number
): Promise<void> {
  await pool.query(
    "UPDATE EMAIL_CAMPAIGNING_LIST SET GROUP_ID = NULL WHERE E_ID = ? AND GROUP_ID = ?",
    [companyId, groupId]
  );
}
