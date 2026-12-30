import { useAuth } from "@/_core/hooks/useAuth";
import { StatusPill } from "@/components/StatusPill";
import { formatDateManila } from "@/lib/datetime";
import { supabase } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
import { PROFILE_VERIFICATION_BUCKET, PROFILE_VERIFICATION_CONTENT_TYPES, PROFILE_VERIFICATION_MAX_BYTES } from "@shared/profileVerification";
import { Loader2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

const when = (value: Date | string | null) => formatDateManila(value);
const Status = StatusPill;

export function ProfileVerificationPanel() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const verificationQuery = trpc.account.verificationMine.useQuery();
  const requestUpload = trpc.account.requestVerificationUpload.useMutation();
  const submitVerification = trpc.account.submitVerification.useMutation();
  const [birthdate, setBirthdate] = useState(user?.birthdate ? new Date(user.birthdate).toISOString().slice(0, 10) : "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [address, setAddress] = useState(user?.address ?? "");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [stage, setStage] = useState<"idle" | "authorizing" | "uploading" | "saving">("idle");
  const status = verificationQuery.data?.status ?? user?.verificationStatus ?? "unverified";
  const canSubmit = status === "unverified" || status === "rejected";
  const isPending = stage !== "idle" || requestUpload.isPending || submitVerification.isPending;
  const stageLabel = stage === "authorizing" ? "Preparing secure upload…"
    : stage === "uploading" ? "Uploading privately…"
      : stage === "saving" ? "Validating and submitting…"
        : "Submit for review";
  const refresh = async () => {
    await Promise.all([utils.account.verificationMine.invalidate(), utils.auth.me.invalidate()]);
  };
  const chooseFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    if (selected && (!PROFILE_VERIFICATION_CONTENT_TYPES.includes(selected.type as typeof PROFILE_VERIFICATION_CONTENT_TYPES[number])
      || selected.size < 1
      || selected.size > PROFILE_VERIFICATION_MAX_BYTES)) {
      setFileError("Choose a JPEG, PNG, or WebP image up to 5 MiB.");
      setFile(null);
      return;
    }
    setFileError("");
    setFile(selected);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || !birthdate || !phone.trim()) return;
    try {
      setStage("authorizing");
      const authorization = await requestUpload.mutateAsync({
        contentType: file.type as typeof PROFILE_VERIFICATION_CONTENT_TYPES[number],
        fileSizeBytes: file.size,
      });
      setStage("uploading");
      const { error } = await supabase.storage
        .from(PROFILE_VERIFICATION_BUCKET)
        .uploadToSignedUrl(authorization.storagePath, authorization.uploadToken, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      setStage("saving");
      await submitVerification.mutateAsync({
        uploadIntent: authorization.uploadIntent,
        birthdate,
        phone,
        address: address || undefined,
        note: note || undefined,
      });
      toast.success("Profile verification submitted for review.");
      setFile(null);
      setNote("");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit profile verification.");
    } finally {
      setStage("idle");
    }
  };

  return <section id="verification" className="agri-card scroll-mt-24 p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-display text-2xl font-bold text-[#264f37]">Profile verification</h2><p className="mt-1 text-sm text-[#5a6d5f]">Submit a private image of your verification document. Only authorized cooperative administrators can review it.</p></div>
      <Status value={status}/>
    </div>
    {verificationQuery.error ? <div className="mt-4"><p role="alert" className="text-sm text-[#a34838]">{verificationQuery.error.message}</p><button type="button" className="agri-ghost mt-2 text-xs" disabled={verificationQuery.isFetching} onClick={() => void verificationQuery.refetch()}>Retry</button></div>
      : verificationQuery.isLoading ? <Loader2 className="mx-auto my-5 animate-spin text-[#3f6f45]"/>
        : <div className="mt-4 space-y-4">
          {status === "pending" && <p role="status" className="rounded-lg bg-[#f7f5ef] p-3 text-sm text-[#5a6d5f]">Your application is awaiting review. You cannot submit another application while one is pending.</p>}
          {status === "approved" && <p role="status" className="rounded-lg bg-[#edf6eb] p-3 text-sm text-[#315640]">Your profile verification is approved.</p>}
          {verificationQuery.data?.submissions.length ? <div className="rounded-xl border border-[#e2e9dd] p-4">
            <h3 className="font-bold text-[#315640]">Submission history</h3>
            <ol className="mt-3 space-y-3">{verificationQuery.data.submissions.map(submission => <li key={submission.id} className="rounded-lg bg-[#f5f7f3] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">Submitted {when(submission.submittedAt)}</span><Status value={submission.status}/></div>
              {submission.reviewedAt && <p className="mt-1 text-xs text-[#5a6d5f]">Reviewed {when(submission.reviewedAt)}</p>}
              {submission.reviewNote && <p className="mt-2 whitespace-pre-wrap text-sm text-[#5a6d5f]">Review note: {submission.reviewNote}</p>}
            </li>)}</ol>
          </div> : <div className="rounded-xl border border-[#e2e9dd] p-4"><h3 className="font-bold text-[#315640]">Submission history</h3><p className="mt-2 text-sm text-[#5a6d5f]">No verification submissions yet.</p></div>}
          {canSubmit && <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
            <label className="field-label">Birthdate<input required type="date" className="field-control" value={birthdate} onChange={event => setBirthdate(event.target.value)} disabled={isPending}/></label>
            <label className="field-label">Contact number<input required type="tel" minLength={7} maxLength={40} className="field-control" value={phone} onChange={event => setPhone(event.target.value)} disabled={isPending}/></label>
            <label className="field-label md:col-span-2">Address (optional)<textarea maxLength={500} className="field-control min-h-20" value={address} onChange={event => setAddress(event.target.value)} disabled={isPending}/></label>
            <label className="field-label md:col-span-2">Verification document image (JPEG, PNG, or WebP; up to 5 MiB)
              <input required type="file" accept="image/jpeg,image/png,image/webp" className="field-control" onChange={chooseFile} disabled={isPending}/>
              {file && <span className="mt-1 block text-xs text-[#5a6d5f]">Selected: {file.name}</span>}
              {fileError && <span role="alert" className="mt-1 block text-xs text-[#a34838]">{fileError}</span>}
            </label>
            <label className="field-label md:col-span-2">Note for the reviewer (optional)<textarea maxLength={600} className="field-control min-h-20" value={note} onChange={event => setNote(event.target.value)} disabled={isPending}/></label>
            <label className="flex items-start gap-2 text-xs leading-5 text-[#5a6d5f] md:col-span-2"><input required type="checkbox" className="mt-1" disabled={isPending}/>I consent to sharing this document and profile details with authorized AgriCoop reviewers for verification. The file is stored privately and is not published.</label>
            <button type="submit" className="agri-button justify-self-start text-sm" disabled={!file || !birthdate || !phone.trim() || Boolean(fileError) || isPending}>
              {isPending && <Loader2 className="animate-spin" size={16}/>} {stageLabel}
            </button>
            {isPending && <p role="status" className="self-center text-xs text-[#5a6d5f]">{stageLabel} Keep this page open until the upload is complete.</p>}
          </form>}
        </div>}
  </section>;
}
