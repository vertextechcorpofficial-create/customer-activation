"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusPill, type Tone } from "./status-pill";
import {
  verificationProofDownloadUrl,
  verificationProofPreviewUrl,
} from "../providers/verification-provider";
import { formatPhtDisplay } from "../utils/pht";
import type {
  VerificationDecisionInput,
  VerificationItem,
} from "../types/verification.schema";

function statusTone(status: VerificationItem["verification_status"]): Tone {
  if (status === "approved") return "success";
  if (status === "rejected") return "destructive";
  return "warning";
}

export function VerificationReviewDialog({
  item,
  open,
  onOpenChange,
  onDecide,
}: {
  item: VerificationItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDecide: (verificationId: number, input: VerificationDecisionInput) => Promise<void>;
}) {
  const [reviewNotes, setReviewNotes] = useState("");
  const [submittingAction, setSubmittingAction] = useState<"approve" | "reject" | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReviewNotes("");
      setValidationError(null);
      setSubmittingAction(null);
    }
  }, [open, item?.verification_id]);

  if (!item) return null;

  const isPending = item.verification_status === "pending";
  const isSubmitting = submittingAction !== null;
  const previewUrl = verificationProofPreviewUrl(item.proof_file_id);
  const downloadUrl = verificationProofDownloadUrl(item.proof_file_id);
  const isImage = Boolean(item.proof_mime?.startsWith("image/"));
  const isPdf = item.proof_mime === "application/pdf";

  const handleAction = async (action: "approve" | "reject") => {
    setValidationError(null);
    const trimmed = reviewNotes.trim();
    if (action === "reject" && !trimmed) {
      setValidationError("Please provide a reason before rejecting.");
      return;
    }
    setSubmittingAction(action);
    try {
      await onDecide(item.verification_id, {
        action,
        review_notes: trimmed || undefined,
      });
      onOpenChange(false);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Failed to save decision");
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[740px]">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle className="line-clamp-1 text-base" title={item.company_name}>
              {item.company_name}
            </DialogTitle>
            <StatusPill tone={statusTone(item.verification_status)} className="capitalize">
              {item.verification_status}
            </StatusPill>
          </div>
          <DialogDescription className="text-xs">
            <span className="font-mono tabular-nums">{item.lead_code}</span> · Requested by{" "}
            {item.agent_name} on{" "}
            <span className="tabular-nums">{formatPhtDisplay(item.created_at)}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
          {/* Transition summary */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3.5 py-2 text-xs">
            <span className="font-medium text-muted-foreground">{item.from_stage_name}</span>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
            <StatusPill tone={item.requested_is_won ? "success" : "destructive"}>
              {item.requested_stage_name}
            </StatusPill>
          </div>

          {/* Lead & Request details */}
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Contact
              </dt>
              <dd className="mt-0.5 truncate font-medium" title={item.contact_name ?? undefined}>
                {item.contact_name || "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Mobile / Email
              </dt>
              <dd className="mt-0.5 truncate" title={item.mobile || item.email || undefined}>
                {item.mobile || item.email || "—"}
              </dd>
            </div>
          </dl>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Agent comment
            </p>
            <div className="max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-muted/20 p-3 text-sm">
              {item.comment}
            </div>
          </div>

          {item.lost_reason ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Lost reason
              </p>
              <div className="max-h-[120px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-muted/20 p-3 text-sm">
                {item.lost_reason}
              </div>
            </div>
          ) : null}

          {/* Proof of transaction */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground" title={item.proof_filename ?? undefined}>
                Proof of transaction{item.proof_filename ? ` — ${item.proof_filename}` : ""}
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button size="sm" variant="outline" className="h-8 gap-1.5 px-2.5 text-xs" asChild>
                  <a href={previewUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-3.5" aria-hidden />
                    Open
                  </a>
                </Button>
                <Button size="sm" variant="outline" className="h-8 gap-1.5 px-2.5 text-xs" asChild>
                  <a href={downloadUrl}>
                    <Download className="size-3.5" aria-hidden />
                    Download
                  </a>
                </Button>
              </div>
            </div>

            {isImage ? (
              <div className="flex justify-center overflow-hidden rounded-lg border border-border/60 bg-muted/20 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt={item.proof_filename ?? "Proof of transaction"}
                  className="max-h-[300px] w-auto rounded object-contain"
                />
              </div>
            ) : isPdf ? (
              <iframe
                src={previewUrl}
                title={item.proof_filename ?? "Proof document"}
                className="h-[340px] w-full rounded-lg border border-border/60 bg-muted/20"
              />
            ) : (
              <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-muted/20 p-4 text-sm">
                <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate" title={item.proof_filename ?? undefined}>
                  {item.proof_filename ?? "Attached proof document"}
                </span>
              </div>
            )}
          </div>

          {/* Decision section */}
          {isPending ? (
            <div className="space-y-1.5 border-t border-border/60 pt-4">
              <Label htmlFor={`review-notes-${item.verification_id}`}>
                Verifier notes{" "}
                <span className="font-normal text-muted-foreground">
                  (required when rejecting)
                </span>
              </Label>
              <Textarea
                id={`review-notes-${item.verification_id}`}
                rows={3}
                value={reviewNotes}
                onChange={(e) => {
                  setReviewNotes(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="Add verification remarks or explain why the request is rejected…"
                className="min-h-[96px] resize-none"
                disabled={isSubmitting}
              />
              {validationError ? (
                <p className="text-xs text-destructive" role="alert">
                  {validationError}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1.5 border-t border-border/60 pt-4 text-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground tabular-nums">
                Reviewed on {formatPhtDisplay(item.reviewed_at)}
              </p>
              <p className="whitespace-pre-wrap break-words text-muted-foreground">
                {item.review_notes || "No verifier notes recorded."}
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 justify-end border-t bg-muted/20 px-6 py-3.5">
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isSubmitting}>
              {isPending ? "Cancel" : "Close"}
            </Button>
          </DialogClose>
          {isPending ? (
            <>
              <Button
                type="button"
                variant="destructive"
                disabled={isSubmitting || !reviewNotes.trim()}
                onClick={() => void handleAction("reject")}
              >
                {submittingAction === "reject" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <XCircle className="size-4" aria-hidden />
                )}
                Reject
              </Button>
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleAction("approve")}
              >
                {submittingAction === "approve" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden />
                )}
                Approve &amp; Lock
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
