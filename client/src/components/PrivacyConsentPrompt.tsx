import { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { shouldPromptPrivacyConsent } from "@/lib/privacyConsentGate";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * One-time privacy consent for accounts created before consent was stored
 * (RA 10173). Accepting records it server-side; declining signs the user out.
 */
export function PrivacyConsentPrompt() {
  const { user, logout } = useAuth();
  const [pathname] = useLocation();
  const utils = trpc.useUtils();
  const [declining, setDeclining] = useState(false);
  const status = trpc.auth.privacyConsent.useQuery(undefined, {
    enabled: Boolean(user),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  const accept = trpc.auth.acceptPrivacy.useMutation({
    onSuccess: data => utils.auth.privacyConsent.setData(undefined, data),
    onError: () => toast.error("We couldn't save your consent. Please try again."),
  });

  const open = shouldPromptPrivacyConsent({
    userPresent: Boolean(user),
    statusLoaded: status.isSuccess,
    consentedAt: status.data?.consentedAt,
    pathname,
  });
  if (!open) return null;

  const busy = accept.isPending || declining;
  return (
    <AlertDialog open>
      <AlertDialogContent className="sm:max-w-lg" onEscapeKeyDown={event => event.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Privacy Notice</AlertDialogTitle>
          <AlertDialogDescription>
            AgriCoop needs your agreement to keep processing your account data under the Data Privacy Act of 2012 (RA 10173).
            Please read the{" "}
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-[#3f6f45] underline underline-offset-2">
              Privacy Notice
            </a>
            . If you decline, you will be signed out.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <button
            type="button"
            className="agri-ghost whitespace-normal text-sm"
            disabled={busy}
            onClick={async () => {
              setDeclining(true);
              try { await logout(); } finally { setDeclining(false); }
            }}
          >
            Decline and sign out
          </button>
          <button
            type="button"
            className="agri-button whitespace-normal text-center text-sm"
            disabled={busy}
            onClick={() => accept.mutate({ agree: true })}
          >
            {accept.isPending ? "Saving…" : "I've read and agree to the Privacy Notice"}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
