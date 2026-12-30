import { PageFrame, PublicHeader, shellContainerClass } from "@/components/AgriShell";
import { chatPageClass, ChatPanels, ChatToolbar, type InboxAction } from "@/components/ChatPanels";
import { useAuth } from "@/_core/hooks/useAuth";
import { formatDateTimeManila } from "@/lib/datetime";
import { trpc } from "@/lib/trpc";
import { useRealtimeStatus } from "@/lib/useRealtimeInvalidation";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { Loader2, MessageCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useSearch } from "wouter";

export default function Messages() {
  const { user, loading } = useAuth();
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search), [search]);
  const [selectedId, setSelectedId] = useState<number | null>(Number(params.get("id")) || null);
  // The chat a link asked for, until it is found or the user picks another one.
  const [linkedId, setLinkedId] = useState<number | null>(Number(params.get("id")) || null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [archivedView, setArchivedView] = useState(false);
  const [reply, setReply] = useState("");
  const [chatOpen, setChatOpen] = useState(Boolean(params.get("id")));
  const utils = trpc.useUtils();
  const threadsQuery = trpc.conversations.mine.useQuery({ kind: "messages", archived: archivedView }, { enabled: !!user, refetchInterval: 15_000 });
  const threads = threadsQuery.data ?? [];
  const linkedMissing = linkedId !== null && threadsQuery.isSuccess && !threads.some(t => t.conversation.id === linkedId);
  const otherViewQuery = trpc.conversations.mine.useQuery({ kind: "messages", archived: !archivedView }, { enabled: !!user && linkedMissing });
  const linkedInOtherView = linkedMissing && (otherViewQuery.data ?? []).some(t => t.conversation.id === linkedId);
  // Never fall back to another chat while the linked one is still being looked up: a reply could go to the wrong person.
  const findingLinked = linkedInOtherView || (linkedMissing && otherViewQuery.isLoading);
  const activeId = findingLinked ? null : selectedId && threads.some(t => t.conversation.id === selectedId)
    ? selectedId
    : threads[0]?.conversation.id ?? null;
  const realtimeStatus = useRealtimeStatus();
  const messagesQuery = trpc.conversations.messages.useQuery(
    { conversationId: activeId! },
    { enabled: !!activeId, refetchInterval: realtimeStatus === "live" ? 30_000 : 5_000 },
  );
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
    const id = Number(params.get("id"));
    if (Number.isFinite(id) && id > 0) { setSelectedId(id); setLinkedId(id); setChatOpen(true); }
  }, [params]);

  // A link can point to an archived chat: open the view that holds it.
  useEffect(() => {
    if (linkedInOtherView) setArchivedView(view => !view);
  }, [linkedInOtherView]);

  if (loading) {
    return (
      <PageFrame>
        <main className={`${shellContainerClass} grid min-h-[50vh] place-items-center py-16`}>
          <Loader2 className="animate-spin text-[#3f6f45]" aria-label="Loading" />
        </main>
      </PageFrame>
    );
  }
  if (!user) {
    return (
      <PageFrame>
        <main className={`${shellContainerClass} py-10`}>
          <div className="agri-card p-5 sm:p-6 text-center">
            <MessageCircle className="mx-auto text-[#3f6f45]" />
            <h1 className="mt-4 font-display text-3xl font-bold text-[#254f37]">Sign in to open messages</h1>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link href="/auth" className="agri-ghost inline-flex min-h-11 items-center no-underline">Login</Link>
              <Link href="/auth?register=1" className="agri-button inline-flex min-h-11 items-center no-underline">Join AgriCoop</Link>
            </div>
          </div>
        </main>
      </PageFrame>
    );
  }

  const runBulk = (action: InboxAction) => {
    if (selectedIds.length) inbox.mutate({ threadIds: selectedIds, action });
  };
  const openThread = (id: number) => {
    setLinkedId(null);
    setSelectedId(id);
    setChatOpen(true);
    if (threads.find(row => row.conversation.id === id)?.inbox?.isRead === 0) inbox.mutate({ threadIds: [id], action: "read" });
  };

  return (
    <>
      <PublicHeader />
      <main className={`${shellContainerClass} ${chatPageClass}`}>
        <ChatToolbar title="Messages" archived={archivedView} onArchived={value => { setLinkedId(null); setArchivedView(value); setSelectedIds([]); setChatOpen(false); }} selectedCount={selectedIds.length} onAction={runBulk}>
          {!archivedView && (
            <button
              type="button"
              className="agri-ghost min-h-11 text-xs"
              onClick={() => {
                const unread = threads.filter(t => t.inbox?.isRead === 0).map(t => t.conversation.id);
                if (!unread.length) return toast.message("No unread conversations.");
                inbox.mutate({ threadIds: unread, action: "read" });
              }}
            >
              Read all
            </button>
          )}
        </ChatToolbar>
        <ChatPanels
          eyebrow="Order chat"
          threads={threads.map(row => ({
            id: row.conversation.id,
            subject: row.conversation.subject,
            meta: [row.conversation.orderId ? `Order #${row.conversation.orderId}` : null, row.productName, formatDateTimeManila(row.conversation.updatedAt)].filter(Boolean).join(" · "),
            unread: row.inbox?.isRead === 0,
            pinned: !!row.inbox?.pinnedAt,
          }))}
          threadsLoading={threadsQuery.isLoading}
          activeId={activeId}
          chatOpen={chatOpen}
          onOpen={openThread}
          onBack={() => setChatOpen(false)}
          selectedIds={selectedIds}
          onSelectedIds={setSelectedIds}
          messages={(messagesQuery.data ?? []).map(row => ({ id: row.message.id, mine: row.message.senderId === user.id, senderName: row.senderName || "Member", body: row.message.body, createdAt: row.message.createdAt }))}
          messagesLoading={messagesQuery.isLoading}
          reply={reply}
          onReply={setReply}
          onSend={() => { if (activeId) send.mutate({ conversationId: activeId, body: reply }); }}
          sending={send.isPending}
          emptyList="No order chats yet. Open Message from an order or product."
          emptyTitle="Your message inbox"
          emptyBody="Buyer–seller chats for orders and listings appear here."
        />
      </main>
    </>
  );
}
