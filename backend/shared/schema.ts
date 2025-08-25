// File: src/shared/schema.ts
import { z } from "zod";

/** Companies (members) */
export const insertCompanySchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(3),
  email: z.string().email().nullable().optional(),
  description: z.string().nullable().optional(),
});

/** Bulk messaging payload
 *  - companyIds: array of company (member) IDs
 *  - groupIds: array of EMAIL_GROUPS.GROUP_ID (string)
 */
export const bulkMessageSchema = z.object({
  message: z.string().min(1),
  delay: z.number().min(0).default(0),
  companyIds: z.array(z.string()).optional().default([]),
  groupIds: z.array(z.string()).optional().default([]),
});

export type InsertCompany = z.infer<typeof insertCompanySchema>;

export type Company = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  description: string | null;
  createdAt: Date;
};

export type MessagingResult = {
  id: string;
  companyId: string; // "" for group sends (we still log phone + name)
  companyName: string;
  phone: string;
  message: string;
  status: "pending" | "delivered" | "failed";
  errorMessage: string | null;
  timestamp: Date;
};

export type InsertMessagingResult = {
  companyId: string | null;
  companyName: string;
  phone: string;
  message: string;
  status: "pending" | "delivered" | "failed";
  errorMessage: string | null;
};

/** DB Groups (EMAIL_GROUPS) */
export type DbGroup = {
  groupId: number;
  groupName: string;
  status: string | null;
};

/** Group create body */
export const createGroupSchema = z.object({
  name: z.string().min(1),
});
export type CreateGroupBody = z.infer<typeof createGroupSchema>;

/** Add members to group (by companyIds or raw phones) */
export const addGroupMembersSchema = z.object({
  companyIds: z.array(z.number()).optional().default([]),
  members: z
    .array(
      z.object({
        phone: z.string().min(3),
        name: z.string().optional(),
        email: z.string().email().nullable().optional(),
        description: z.string().nullable().optional(),
      })
    )
    .optional()
    .default([]),
});
export type AddGroupMembersBody = z.infer<typeof addGroupMembersSchema>;

/** Exported type for requests that several components expect */
export type BulkMessageRequest = z.infer<typeof bulkMessageSchema>;
