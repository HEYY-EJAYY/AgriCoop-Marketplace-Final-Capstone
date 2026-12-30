import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
import { PAYMENT_PROOF_BUCKET, PAYMENT_PROOF_CONTENT_TYPES, PAYMENT_PROOF_MAX_BYTES } from "@shared/paymentProofs";
import { paymentMethodLabel } from "@shared/paymentMethods";
import { Loader2 } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

const peso = (cents: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(cents / 100);
const Status = StatusPill;

export function BuyerPaymentProof({ payment, onSubmitted }: { payment: any; onSubmitted: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [uploadStage, setUploadStage] = useState<"idle" | "authorizing" | "uploading" | "saving">("idle");
  const previewUrl = useMemo(() => file ? URL.createObjectURL(file) : null, [file]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const upload = trpc.payments.uploadProof.useMutation();
  const finalizeUpload = trpc.payments.finalizeProofUpload.useMutation();
  const canSubmitProof = (payment.status === "pending" || payment.status === "failed")
    && payment.proofStatus !== "pending"
    && payment.proofStatus !== "verified"
    && payment.orderStatus !== "cancelled"
    && payment.orderStatus !== "completed";
  const submitProof = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    try {
      setUploadStage("authorizing");
      const authorization = await upload.mutateAsync({
        orderId: payment.orderId,
        fileName: file.name,
        contentType: file.type as typeof PAYMENT_PROOF_CONTENT_TYPES[number],
        fileSizeBytes: file.size,
      });
      setUploadStage("uploading");
      const { error } = await supabase.storage
        .from(PAYMENT_PROOF_BUCKET)
        .uploadToSignedUrl(authorization.storagePath, authorization.uploadToken, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      setUploadStage("saving");
      await finalizeUpload.mutateAsync({ orderId: payment.orderId, uploadIntent: authorization.uploadIntent });
      toast.success("Payment proof submitted for verification.");
      setFile(null);
      onSubmitted();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit payment proof.");
    } finally {
      setUploadStage("idle");
    }
  };
  const isUploading = uploadStage !== "idle" || upload.isPending || finalizeUpload.isPending;
  const uploadStageLabel = uploadStage === "authorizing" ? "Preparing secure upload…"
    : uploadStage === "uploading" ? "Uploading privately…"
      : uploadStage === "saving" ? "Verifying and saving…"
        : "Submit proof";
  return <article className="rounded-xl border border-[#e3e9de] p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="font-bold text-[#315640]">Order #{payment.orderId} · {peso(payment.amountCents)}</p><p className="mt-1 text-xs text-[#5a6d5f]">{paymentMethodLabel(payment.paymentMethod)} payment · Transaction #{payment.id}</p></div>
      <Status value={payment.status}/>
    </div>
    {payment.reviewNote && <p className="mt-3 rounded-lg bg-[#f7f5ef] p-3 text-sm text-[#5a6d5f]">Admin review note: {payment.reviewNote}</p>}
    {canSubmitProof ? <form onSubmit={submitProof} className="mt-4 grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
      <label className="field-label">Payment receipt image (JPEG, PNG, or WebP; up to 5 MiB)<input required className="field-control" type="file" accept="image/jpeg,image/png,image/webp" disabled={isUploading} onChange={event => {
        const selected = event.currentTarget.files?.[0] ?? null;
        event.currentTarget.value = "";
        if (selected && (!PAYMENT_PROOF_CONTENT_TYPES.includes(selected.type as typeof PAYMENT_PROOF_CONTENT_TYPES[number]) || selected.size > PAYMENT_PROOF_MAX_BYTES)) {
          setFileError("Choose a JPEG, PNG, or WebP receipt image that is 5 MiB or less.");
          setFile(null);
          return;
        }
        setFileError("");
        setFile(selected);
      }}/></label>
      <button className="agri-button" disabled={!file || isUploading}>{isUploading ? <Loader2 className="animate-spin" size={16}/> : null} {uploadStageLabel}</button>
      {isUploading && <p role="status" className="text-xs text-[#5a6d5f] md:col-span-2">{uploadStageLabel} Keep this page open until the upload is complete.</p>}
      {fileError && <p role="alert" className="text-xs text-[#a34838] md:col-span-2">{fileError}</p>}
      {previewUrl && <img src={previewUrl} alt="Selected payment receipt preview" className="max-h-56 rounded-lg border border-[#e3e9de] object-contain md:col-span-2"/>}
    </form> : <p className="mt-3 text-sm text-[#5a6d5f]">{payment.status === "awaiting_verification" ? "Your receipt is awaiting Admin review." : "This payment is no longer accepting proof submissions."}</p>}
  </article>;
}
