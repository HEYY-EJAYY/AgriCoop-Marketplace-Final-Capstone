import { PageFrame, marketingShellClass } from "@/components/AgriShell";
import { chatPageClass, ChatPanels, ChatToolbar, type InboxAction } from "@/components/ChatPanels";
import { useAuth } from "@/_core/hooks/useAuth";
import { formatDateTimeManila } from "@/lib/datetime";
import { trpc } from "@/lib/trpc";
import { useRealtimeStatus } from "@/lib/useRealtimeInvalidation";
import { supabase } from "@/lib/supabase";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { useEffect, useState } from "react";
import { Loader2, MessageCircle, Send } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";

export default function Support() {
  const { user, loading } = useAuth();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [archivedView, setArchivedView] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [composing, setComposing] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const utils = trpc.useUtils();
  const threadsQuery = trpc.conversations.mine.useQuery(
    { kind: "support", archived: archivedView },
    { enabled: !!user, refetchInterval: 15_000 },
  );
  const threads = threadsQuery.data ?? [];
  const activeId = selectedId && threads.some(t => t.conversation.id === selectedId)
    ? selectedId
    : threads[0]?.conversation.id ?? null;
  const realtimeStatus = useRealtimeStatus();
  const messagesQuery = trpc.conversations.messages.useQuery(
    { conversationId: activeId! },
    { enabled: !!activeId, refetchInterval: realtimeStatus === "live" ? 30_000 : 5_000, refetchOnWindowFocus: true },
  );
  const create = trpc.conversations.create.useMutation({
    onSuccess: data => {
      setSubject("");
      setBody("");
      setSelectedId(data.conversationId);
      setComposing(false);
      setChatOpen(true);
      void utils.conversations.mine.invalidate();
      toast.success("Inquiry sent to AgriCoop support.");
    },
    onError: error => toast.error(toUserFacingErrorMessage(error.message)),
  });
  const send = trpc.conversations.send.useMutation({
    onSuccess: () => {
      setReply("");
      void utils.conversations.messages.invalidate({ conversationId: activeId! });
      void utils.conversations.mine.invalidate();
    },
    onError: error => toast.error(toUserFacingErrorMessage(error.message)),
  });
  const inbox = trpc.conversations.updateInbox.useMutation({
    onSuccess: (_data, variables) => {
      setSelectedIds([]);
      void utils.conversations.mine.invalidate();
      if (variables.action !== "read") toast.success("Inbox updated.");
    },
    onError: error => toast.error(toUserFacingErrorMessage(error.message)),
  });

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    let controller: AbortController | null = null;
    let retryTimer: number | null = null;
    let retryDelay = 1_000;
    const connect = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!data.session?.access_token) throw new Error("No active session.");
        controller = new AbortController();
        const response = await fetch(`/api/conversations/${activeId}/stream`, {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw new Error("Conversation stream is unavailable.");
        retryDelay = 1_000;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf("\n\n");
          while (boundary >= 0) {
            const block = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const eventName = block.split("\n").find(line => line.startsWith("event:"))?.slice(6).trim();
            if (eventName === "message") {
              void utils.conversations.messages.invalidate({ conversationId: activeId });
              void utils.conversations.mine.invalidate();
            }
            boundary = buffer.indexOf("\n\n");
          }
        }
        if (!cancelled) throw new Error("Conversation stream closed.");
      } catch {
        if (!cancelled) {
          retryTimer = window.setTimeout(() => void connect(), retryDelay);
          retryDelay = Math.min(retryDelay * 2, 30_000);
        }
      }
    };
    void connect();
    return () => {
      cancelled = true;
      controller?.abort();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [activeId, utils]);

  const runBulk = (action: InboxAction) => {
    if (selectedIds.length) inbox.mutate({ threadIds: selectedIds, action });
  };

  if (loading) {
    return (
      <PageFrame>
        <main className={`${marketingShellClass} py-16`}>
          <div className="grid min-h-[40vh] place-items-center" data-testid="support-auth-loading">
            <Loader2 className="animate-spin text-[#4e8257]" aria-label="Loading" />
          </div>
        </main>
      </PageFrame>
    );
  }

  if (!user) {
    return (
      <PageFrame>
        <main className={`${marketingShellClass} py-10`}>
          <div className="agri-card p-5 sm:p-6 text-center">
            <MessageCircle className="mx-auto text-[#6d9852]" />
            <h1 className="mt-4 font-display text-3xl font-bold text-[#254f37]">Sign in to open an inquiry</h1>
            <p className="mt-2 text-sm text-[#4a5c50]">Order coordination with sellers belongs under Messages, not here.</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link href="/auth" className="agri-ghost inline-flex min-h-11 items-center no-underline">Login</Link>
              <Link href="/auth?register=1" className="agri-button inline-flex min-h-11 items-center no-underline">Join AgriCoop</Link>
            </div>
          </div>
        </main>
      </PageFrame>
    );
  }

  // With no conversations yet, open on the form instead of an empty inbox.
  const showForm = composing || (!archivedView && !threadsQuery.isLoading && threads.length === 0);
  return (
    <PageFrame>
      {/* Leaves room for the fixed bottom bar on phones, so the message box is never behind it. */}
      <main className={`${marketingShellClass} ${chatPageClass} max-md:h-[calc(100dvh-7.75rem-env(safe-area-inset-bottom)-1px)]`}>
        <ChatToolbar title="Support" archived={archivedView} onArchived={value => { setArchivedView(value); setSelectedIds([]); setComposing(false); setChatOpen(false); }} selectedCount={selectedIds.length} onAction={runBulk}>
          <button type="button" className="agri-button min-h-11 text-sm" onClick={() => setComposing(true)}>New inquiry</button>
        </ChatToolbar>
        <p className="shrink-0 text-sm text-[#4a5c50]">Account, billing and platform help. To chat about an order, use Messages.</p>
        <ChatPanels
          eyebrow="Platform support"
          threads={threads.map(row => ({
            id: row.conversation.id,
            subject: row.conversation.subject,
            meta: `${row.ownerName || "Member"} · ${formatDateTimeManila(row.conversation.updatedAt)}`,
            unread: row.inbox?.isRead === 0,
            pinned: !!row.inbox?.pinnedAt,
          }))}
          threadsLoading={threadsQuery.isLoading}
          activeId={activeId}
          chatOpen={chatOpen}
          onOpen={id => {
            setSelectedId(id);
            setComposing(false);
            setChatOpen(true);
            if (threads.find(row => row.conversation.id === id)?.inbox?.isRead === 0) inbox.mutate({ threadIds: [id], action: "read" });
          }}
          onBack={() => setChatOpen(false)}
          selectedIds={selectedIds}
          onSelectedIds={setSelectedIds}
          messages={(messagesQuery.data ?? []).map(row => ({ id: row.message.id, mine: row.message.senderId === user.id, senderName: row.senderName || "AgriCoop support", body: row.message.body, createdAt: row.message.createdAt }))}
          messagesLoading={messagesQuery.isLoading}
          reply={reply}
          onReply={setReply}
          onSend={() => { if (activeId) send.mutate({ conversationId: activeId, body: reply }); }}
          sending={send.isPending}
          emptyList={archivedView ? "No archived inquiries." : "No platform inquiries yet."}
          emptyTitle="Your support inbox"
          emptyBody="Platform help conversations appear here."
          listNote="Admins can see and reply to platform inquiries."
          compose={showForm ? (
            <form className="mx-auto max-w-xl" onSubmit={event => { event.preventDefault(); create.mutate({ subject, body }); }}>
              <h2 className="font-display text-2xl font-bold text-[#264f37]">New inquiry</h2>
              <p className="mt-1 text-sm text-[#5a6d5f]">Platform help only, not for messaging sellers about an order.</p>
              <label className="field-label mt-4">
                Subject
                <input required minLength={3} maxLength={180} className="field-control" value={subject} onChange={event => setSubject(event.target.value)} placeholder="e.g. Account access" />
              </label>
              <label className="field-label mt-4">
                Message
                <textarea required maxLength={2000} className="field-control min-h-28 resize-y" value={body} onChange={event => setBody(event.target.value)} placeholder="Tell support what you need." />
              </label>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="agri-button min-h-11 text-sm" disabled={create.isPending}>
                  {create.isPending ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />} Send to support
                </button>
                {threads.length > 0 && <button type="button" className="agri-ghost min-h-11 text-sm" onClick={() => setComposing(false)}>Cancel</button>}
              </div>
            </form>
          ) : undefined}
        />
      </main>
    </PageFrame>
  );
}
