import { formatDateTimeManila } from "@/lib/datetime";
import { ArrowLeft, Loader2, MessageCircle, Pin, Send } from "lucide-react";
import { ReactNode, useEffect, useRef, useState } from "react";

const CONVERSATION_PAGE = 30;

export type ChatThread = { id: number; subject: string | null; meta: string; unread: boolean; pinned: boolean };
export type ChatMessage = { id: number; mine: boolean; senderName: string; body: string; createdAt: Date | string };

type Props = {
  eyebrow: string;
  threads: ChatThread[];
  threadsLoading: boolean;
  activeId: number | null;
  /** On phones only one side shows: the list, or the open conversation. */
  chatOpen: boolean;
  onOpen: (id: number) => void;
  onBack: () => void;
  selectedIds: number[];
  onSelectedIds: (ids: number[]) => void;
  messages: ChatMessage[];
  messagesLoading: boolean;
  reply: string;
  onReply: (value: string) => void;
  onSend: () => void;
  sending: boolean;
  emptyList: string;
  emptyTitle: string;
  emptyBody: string;
  listNote?: string;
  /** Replaces the conversation, for example with a "New inquiry" form. */
  compose?: ReactNode;
};

/** Height of the area under the sticky header, so the message box is always on screen. */
export const chatPageClass = "flex h-[calc(100dvh-4rem-1px)] min-h-[30rem] flex-col gap-3 py-4 lg:h-[calc(100dvh-4.25rem-1px)]";

/** Conversation list and open chat, each with its own scroll area. */
export function ChatPanels(props: Props) {
  const { threads, activeId, selectedIds, messages, compose } = props;
  const [shown, setShown] = useState(CONVERSATION_PAGE);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const lastMessageId = messages[messages.length - 1]?.id;
  const active = threads.find(thread => thread.id === activeId);
  // Scroll the message area only; scrollIntoView would also move the page.
  useEffect(() => {
    const area = messagesRef.current;
    if (area) area.scrollTop = area.scrollHeight;
  }, [activeId, lastMessageId, props.chatOpen]);

  const showChat = props.chatOpen || Boolean(compose);
  return (
    <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className={`agri-card min-h-0 flex-col overflow-hidden lg:flex ${showChat ? "hidden" : "flex"}`} data-testid="chat-list">
        <div className="flex shrink-0 items-center justify-between border-b border-[#e3e9de] p-3">
          <h2 className="font-display text-lg font-bold text-[#264f37]">Conversations</h2>
          <label className="flex items-center gap-2 text-xs font-bold text-[#4c5f52]">
            <input
              type="checkbox"
              aria-label="Select all conversations"
              checked={threads.length > 0 && selectedIds.length === threads.length}
              onChange={() => props.onSelectedIds(selectedIds.length === threads.length ? [] : threads.map(thread => thread.id))}
            />
            Select all
          </label>
        </div>
        {props.listNote && <p className="shrink-0 border-b border-[#e3e9de] px-3 py-2 text-xs text-[#5a6d5f]">{props.listNote}</p>}
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          data-testid="chat-list-scroll"
          onScroll={event => {
            const list = event.currentTarget;
            if (list.scrollHeight - list.scrollTop - list.clientHeight < 200 && shown < threads.length) setShown(count => count + CONVERSATION_PAGE);
          }}
        >
          {props.threadsLoading ? <Loader2 className="mx-auto my-8 animate-spin text-[#3f6f45]" aria-label="Loading conversations" /> : threads.length ? threads.slice(0, shown).map(thread => (
            <div key={thread.id} className={`flex items-start gap-2 border-b border-[#edf0e9] p-3 ${thread.id === activeId && !compose ? "bg-[#e4efdd]" : thread.unread ? "bg-[#f7fbf4]" : ""}`}>
              <input
                type="checkbox"
                className="mt-1"
                aria-label={`Select conversation: ${thread.subject ?? `#${thread.id}`}`}
                checked={selectedIds.includes(thread.id)}
                onChange={() => props.onSelectedIds(selectedIds.includes(thread.id) ? selectedIds.filter(id => id !== thread.id) : [...selectedIds, thread.id])}
              />
              <button type="button" className="min-w-0 flex-1 text-left" aria-current={thread.id === activeId ? "true" : undefined} onClick={() => props.onOpen(thread.id)}>
                <span className={`flex items-center gap-1 text-[#315640] ${thread.unread ? "font-extrabold" : "font-bold"}`}>{thread.pinned && <Pin size={12} />}{thread.subject}</span>
                <span className="mt-1 block text-xs text-[#5a6d5f]">{thread.meta}</span>
              </button>
            </div>
          )) : <p className="p-5 text-sm text-[#5a6d5f]">{props.emptyList}</p>}
        </div>
      </aside>

      <section className={`agri-card min-h-0 min-w-0 flex-col overflow-hidden lg:flex ${showChat ? "flex" : "hidden"}`} data-testid="chat-pane">
        {compose ? <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">{compose}</div> : activeId ? (
          <>
            <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9de] px-4 py-3 sm:px-6">
              <button type="button" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#1f5a3c] hover:bg-[#edf3e9] lg:hidden" aria-label="Back to conversations" onClick={props.onBack}><ArrowLeft size={20} /></button>
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-[.13em] text-[#48703a]">{props.eyebrow}</p>
                <h2 className="truncate font-display text-xl font-bold text-[#264f37]">{active?.subject ?? "Conversation"}</h2>
              </div>
            </div>
            <div ref={messagesRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6" data-testid="chat-messages" tabIndex={0} role="region" aria-label="Messages">
              {props.messagesLoading ? <Loader2 className="mx-auto my-8 animate-spin text-[#3f6f45]" aria-label="Loading messages" /> : messages.length ? messages.map(message => (
                <div key={message.id} className={`w-fit max-w-[85%] rounded-2xl p-4 ${message.mine ? "ml-auto bg-[#e0eed7]" : "bg-[#f2f6ef]"}`}>
                  <p className="text-xs font-bold text-[#45614e]">{message.senderName}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-[#385644]">{message.body}</p>
                  <p className="mt-2 text-[11px] text-[#5a6d5f]">{formatDateTimeManila(message.createdAt)}</p>
                </div>
              )) : <p className="text-sm text-[#5a6d5f]">No messages yet.</p>}
            </div>
            <form
              onSubmit={event => { event.preventDefault(); if (props.reply.trim()) props.onSend(); }}
              className="flex shrink-0 gap-2 border-t border-[#e3e9de] px-4 py-3 sm:px-6"
              data-testid="chat-composer"
            >
              <textarea
                required
                rows={1}
                maxLength={2000}
                aria-label="Message"
                className="field-control min-h-12 flex-1 resize-none"
                value={props.reply}
                onChange={event => props.onReply(event.target.value)}
                placeholder="Write a message…"
              />
              <button className="agri-button min-h-11 self-end" aria-label="Send message" disabled={props.sending || !props.reply.trim()}>
                {props.sending ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
              </button>
            </form>
          </>
        ) : (
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div>
              <MessageCircle className="mx-auto text-[#7ba15b]" size={38} />
              <h2 className="mt-4 font-display text-2xl font-bold text-[#264f37]">{props.emptyTitle}</h2>
              <p className="mt-2 text-sm text-[#5a6d5f]">{props.emptyBody}</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export type InboxAction = "read" | "pin" | "unpin" | "archive" | "unarchive" | "delete" | "restore";

/** Inbox / Archived switch, plus bulk actions once something is selected. */
export function ChatToolbar({ title, archived, onArchived, selectedCount, onAction, children }: {
  title: string;
  archived: boolean;
  onArchived: (value: boolean) => void;
  selectedCount: number;
  onAction: (action: InboxAction) => void;
  children?: ReactNode;
}) {
  const actions: Array<[InboxAction, string]> = archived
    ? [["unarchive", "Unarchive"], ["restore", "Restore"]]
    : [["read", "Mark read"], ["pin", "Pin"], ["unpin", "Unpin"], ["archive", "Archive"], ["delete", "Delete"]];
  const tabClass = (on: boolean) => `min-h-11 rounded-xl px-3 text-sm font-bold ${on ? "bg-[#1f4f36] text-white" : "bg-[#edf3e9] text-[#315640]"}`;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <h1 className="mr-2 font-display text-2xl font-bold text-[#174a31]">{title}</h1>
      <button type="button" className={tabClass(!archived)} aria-pressed={!archived} onClick={() => onArchived(false)}>Inbox</button>
      <button type="button" className={tabClass(archived)} aria-pressed={archived} onClick={() => onArchived(true)}>Archived</button>
      {selectedCount > 0 ? (
        <>
          <span className="ml-2 text-sm font-bold text-[#315640]">{selectedCount} selected</span>
          {actions.map(([action, label]) => (
            <button key={action} type="button" className={`agri-ghost min-h-11 text-xs ${action === "delete" ? "text-[#a34838]" : ""}`} onClick={() => onAction(action)}>{label}</button>
          ))}
        </>
      ) : children}
    </div>
  );
}
