import { z } from "zod";

export const VERIFICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VerificationDecisionSchema = z
  .object({
    action: z.enum(["approve", "reject"]),
    review_notes: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.action !== "reject" || Boolean(v.review_notes && v.review_notes.length > 0), {
    message: "Rejection reason is required",
    path: ["review_notes"],
  });

export type VerificationDecisionInput = z.infer<typeof VerificationDecisionSchema>;

export interface VerificationRow {
  verification_id: number;
  lead_id: number;
  from_stage_id: number;
  requested_stage_id: number;
  requested_by_agent: number;
  requested_by_user: number | null;
  comment: string;
  lost_reason: string | null;
  proof_file_id: string;
  verification_status: VerificationStatus;
  reviewed_by_user: number | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_by: number | null;
  created_at: string;
  updated_by: number | null;
  updated_at: string;
}

export interface VerificationItem extends VerificationRow {
  lead_code: string;
  company_name: string;
  contact_name: string | null;
  mobile: string | null;
  email: string | null;
  from_stage_name: string;
  requested_stage_name: string;
  requested_is_won: boolean;
  requested_is_lost: boolean;
  agent_name: string;
  proof_filename: string | null;
  proof_mime: string | null;
}

export interface VerificationListResult {
  items: VerificationItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    pendingCount: number;
  };
}
