"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, FileText, Loader2, ShieldAlert, Upload, X } from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusPill } from "./status-pill";
import { stageTone } from "../lib/stage-tone";
import { uploadMoveProof } from "../providers/proof-provider";
import { moveLeadStage } from "../providers/stage-provider";
import { isTerminalStage, type Stage } from "../types/pipeline.schema";

const ACCEPTED_TYPES = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.xls,.xlsx";
const MAX_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface MoveLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: number;
  leadLabel: string;
  fromStage?: Stage | null;
  targetStage: Stage | null;
  onSuccess: () => void;
}

/**
 * Mandatory confirmation dialog for every stage transition.
 * Comment is always required; proof of transaction is optional on non-terminal
 * stages and required when moving to a terminal (Closed Won / Closed Lost) stage.
 */
export function MoveLeadDialog({
  open,
  onOpenChange,
  leadId,
  leadLabel,
  fromStage,
  targetStage,
  onSuccess,
}: MoveLeadDialogProps) {
  const [comment, setComment] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setComment("");
      setLostReason("");
      setFile(null);
      setFileError(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, [open, leadId, targetStage?.stage_id]);

  const terminal = targetStage ? isTerminalStage(targetStage) : false;
  const isLost = targetStage ? Number(targetStage.is_lost) === 1 : false;

  const canSubmit =
    Boolean(targetStage) &&
    comment.trim().length > 0 &&
    (!isLost || lostReason.trim().length > 0) &&
    (!terminal || file !== null) &&
    !fileError &&
    !isSubmitting;

  const handleFileChange = (picked: File | null) => {
    setFileError(null);
    if (!picked) {
      setFile(null);
      return;
    }
    if (picked.size > MAX_BYTES) {
      setFile(null);
      setFileError("File exceeds the 10 MB size limit.");
      return;
    }
    setFile(picked);
  };

  const handleClearFile = () => {
    setFile(null);
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStage || !canSubmit) return;

    setIsSubmitting(true);
    try {
      let proofFileId: string | null = null;
      if (file) {
        const uploaded = await uploadMoveProof(file);
        proofFileId = uploaded.id;
      }

      const result = await moveLeadStage(leadId, {
        stage_id: targetStage.stage_id,
        comment: comment.trim(),
        lost_reason: isLost ? lostReason.trim() : undefined,
        proof_file_id: proofFileId,
      });

      if (result.status === "pending_verification") {
        toast.success("Submitted for verification", {
          description: `${leadLabel} is locked under verification for ${targetStage.stage_name}.`,
        });
      } else {
        toast.success("Stage updated", {
          description: `${leadLabel} moved to ${targetStage.stage_name}.`,
        });
      }

      onOpenChange(false);
      onSuccess();
    } catch (err) {
      toast.error("Failed to move the lead", {
        description: err instanceof Error ? err.message : "Something went wrong",
      });
    } finally {
      setIsSubmitting(false);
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
      <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[560px]">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle className="line-clamp-1">
            {terminal ? `Request ${targetStage?.stage_name ?? "terminal stage"}` : `Move to ${targetStage?.stage_name ?? "stage"}`}
          </DialogTitle>
          <DialogDescription className="truncate" title={leadLabel}>
            {leadLabel}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            {targetStage ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                <StatusPill tone={fromStage ? stageTone(fromStage) : "neutral"}>
                  {fromStage?.stage_name ?? "Current stage"}
                </StatusPill>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                <StatusPill tone={stageTone(targetStage)}>
                  {targetStage.stage_name}
                </StatusPill>
              </div>
            ) : null}

            {terminal ? (
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-foreground"
              >
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <p className="leading-relaxed">
                  Moving to a terminal stage requires proof of transaction and verifier approval.
                  The lead will stay in its current stage and remain locked under verification until reviewed.
                </p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor={`move-comment-${leadId}`}>
                Comment <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id={`move-comment-${leadId}`}
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Summarize what happened to justify this stage move…"
                className="min-h-[100px] resize-none"
                disabled={isSubmitting}
              />
            </div>

            {isLost ? (
              <div className="space-y-1.5">
                <Label htmlFor={`move-lost-reason-${leadId}`}>
                  Lost reason <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  id={`move-lost-reason-${leadId}`}
                  rows={2}
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  placeholder="e.g. Budget constraints, chose competitor, unresponsive"
                  className="resize-none"
                  disabled={isSubmitting}
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor={`move-proof-${leadId}`}>
                Proof of transaction{" "}
                {terminal ? (
                  <span className="text-destructive">*</span>
                ) : (
                  <span className="font-normal text-muted-foreground">(optional)</span>
                )}
              </Label>
              <Input
                ref={fileInputRef}
                id={`move-proof-${leadId}`}
                type="file"
                accept={ACCEPTED_TYPES}
                disabled={isSubmitting}
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              />
              <p className="text-xs text-muted-foreground">
                Images (JPG, PNG, WebP, GIF), PDF, Word, or Excel — max 10 MB.
              </p>
              {fileError ? (
                <p className="text-xs text-destructive" role="alert">
                  {fileError}
                </p>
              ) : null}
              {file ? (
                <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate font-medium" title={file.name}>
                      {file.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      ({formatBytes(file.size)})
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0"
                    aria-label="Remove attached file"
                    disabled={isSubmitting}
                    onClick={handleClearFile}
                  >
                    <X className="size-3.5" aria-hidden />
                  </Button>
                </div>
              ) : null}
            </div>
          </div>

          <DialogFooter className="shrink-0 justify-end border-t bg-muted/20 px-6 py-4">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isSubmitting}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Upload className="size-4" aria-hidden />
              )}
              {terminal ? "Submit for verification" : "Move lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
