"use client";

import { useEffect, useRef, useState } from "react";

type Turn = { you: string; text?: string; images?: string[]; error?: string | null; pending?: any; responseId?: string };
type Chat = { id: string; title: string; turns: Turn[]; conversation?: string; updatedAt: number };

const STORAGE_KEY = "gostudio-chat-history";
const EXAMPLES = [
  "A product photo of a blue ceramic mug on a white table",
  "A poster for a weekend coffee festival",
  "A cosy reading corner in morning light",
];

export default function Home() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [conversation, setConversation] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatId, setChatId] = useState("");
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const promptInput = useRef<HTMLInputElement>(null);
  const [showLink, setShowLink] = useState(false);
  const [preview, setPreview] = useState("");

  // Thumbnail for the attached photo.
  useEffect(() => {
    if (!file) return setPreview("");
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Load saved chats when the app opens.
  useEffect(() => {
    let saved: Chat[] = [];
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      if (!Array.isArray(saved)) saved = (saved as any).chats ?? []; // older format
    } catch {}
    setChats(saved);
    const latest = [...saved].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    setChatId(latest?.id ?? crypto.randomUUID());
    setTurns(latest?.turns ?? []);
    setConversation(latest?.conversation);
    setHistoryLoaded(true);
  }, []);

  // Keep the open chat in the list. Just opening a chat doesn't reorder it.
  useEffect(() => {
    if (!chatId || turns.length === 0) return;
    setChats((all) => {
      const old = all.find((c) => c.id === chatId);
      if (old && old.turns === turns && old.conversation === conversation) return all;
      const chat = { id: chatId, title: turns[0].you.slice(0, 45), turns, conversation, updatedAt: Date.now() };
      return [chat, ...all.filter((c) => c.id !== chatId)];
    });
  }, [turns, conversation, chatId]);

  useEffect(() => {
    if (!historyLoaded) return; // never overwrite history before it is read
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
    } catch (error) {
      console.error("Could not save chat history:", error);
    }
  }, [chats, historyLoaded]);

  function clearInputs() {
    setDraft("");
    setFile(null);
    setImageUrl("");
    setShowLink(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  function openChat(chat?: Chat) {
    setChatId(chat?.id ?? crypto.randomUUID());
    setTurns(chat?.turns ?? []);
    setConversation(chat?.conversation);
    clearInputs();
  }

  function deleteChat(id: string) {
    if (busy) return;
    setChats((all) => all.filter((c) => c.id !== id));
    if (id === chatId) openChat(); // deleted the open chat, so start a new one
  }

  async function send(form: FormData, index: number) {
    setBusy(true);
    const update = (patch: Partial<Turn>) => setTurns((all) => all.map((t, i) => (i === index ? { ...t, ...patch } : t)));
    try {
      const res = await fetch("/api/chat", { method: "POST", body: form });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        update({ error: body?.error ?? "The request failed. Try again." });
      } else {
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const lines = (buffer + value).split("\n");
          buffer = lines.pop()!;
          for (const line of lines) {
            const data = JSON.parse(line);
            if (data.conversation) setConversation(data.conversation);
            update(data);
          }
        }
      }
    } catch (error) {
      console.error("Chat error:", error);
      update({ error: "The connection dropped. Try again." });
    }
    setBusy(false);
  }

  // Send the user's reply to a question or approval from the agent.
  function reply(i: number, answer: object) {
    const form = new FormData();
    form.set("responseId", turns[i].responseId!);
    form.set("answer", JSON.stringify({ input_request_id: turns[i].pending.id, answer }));
    setTurns((all) => all.map((t, n) => (n === i ? { ...t, pending: null, error: null } : t)));
    send(form, i);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;

    // If the agent asked a question, the typed text answers it.
    const last = turns.length - 1;
    const pending = turns[last]?.pending;
    if (pending?.kind === "clarification") {
      setDraft("");
      reply(last, {
        kind: "answers",
        answers: pending.questions.map((q: any) => ({ question_id: q.id, selected_option_ids: [], text })),
      });
      return;
    }

    const form = new FormData();
    form.set("text", text);
    if (conversation) form.set("conversation", conversation);
    if (file) form.set("image", file);
    if (imageUrl.trim()) form.set("imageUrl", imageUrl.trim());
    setTurns([...turns, { you: text }]);
    clearInputs();
    send(form, turns.length);
  }

  return (
    <main>
      <aside>
        <button className="new" onClick={() => openChat()} disabled={busy}>New chat</button>
        {chats.map((chat) => (
          <div className="row" key={chat.id}>
            <button className="title" onClick={() => openChat(chat)} disabled={busy} aria-current={chat.id === chatId ? "page" : undefined}>
              {chat.title}
            </button>
            <details name="chat-menu">
              <summary aria-label={`Options for ${chat.title}`}>⋯</summary>
              <button onClick={() => deleteChat(chat.id)} disabled={busy}>Delete</button>
            </details>
          </div>
        ))}
      </aside>

      <div className="chat">
        {turns.length === 0 && (
          <div className="welcome">
            <h1>What should we make?</h1>
            <p>Describe an image, or attach a photo to edit.</p>
            {EXAMPLES.map((example) => (
              <button key={example} className="chip" onClick={() => { setDraft(example); promptInput.current?.focus(); }}>
                {example}
              </button>
            ))}
          </div>
        )}

        {turns.map((t, i) => (
          <section key={i}>
            <p className="you">{t.you}</p>
            <p>{t.text}</p>
            {t.images?.map((url) => (
              <figure key={url}>
                <img src={url} alt={t.you} />
                <figcaption>
                  {i === turns.length - 1 && <button onClick={() => promptInput.current?.focus()}>Edit this</button>}
                  <a href={url} target="_blank" rel="noreferrer">Open full size</a>
                </figcaption>
              </figure>
            ))}

            {t.pending && (
              <div>
                <p>{t.pending.prompt}</p>
                {t.pending.questions?.map((q: any) => <p key={q.id}>{q.text}</p>)}
                {t.pending.kind === "approval" &&
                  ["approve", "reject"].map((decision) => (
                    <button key={decision} disabled={busy} onClick={() => reply(i, { kind: "approval", decision })}>
                      {decision}
                    </button>
                  ))}
                {t.pending.questions?.length === 1 &&
                  t.pending.questions[0].options.map((o: any) => (
                    <button key={o.id} disabled={busy} onClick={() => reply(i, { kind: "answers", answers: [{ question_id: t.pending.questions[0].id, selected_option_ids: [o.id] }] })}>
                      {o.label}
                    </button>
                  ))}
              </div>
            )}
            {busy && i === turns.length - 1 && (
              <p role="status" className={t.images?.length ? "working" : "working card"}>Creating your image…</p>
            )}

            {t.error && <p role="alert">{t.error}</p>}
          </section>
        ))}

        <form onSubmit={submit}>
          <input ref={promptInput} className="prompt" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Describe an image or an edit" aria-label="Your request" disabled={busy} />
          {showLink && (
            <input type="url" className="link" value={imageUrl} placeholder="Paste a direct image link" aria-label="Image link" disabled={busy}
              onChange={(e) => { setImageUrl(e.target.value); setFile(null); if (fileInput.current) fileInput.current.value = ""; }} />
          )}
          {preview && (
            <div className="thumb">
              <img src={preview} alt="Attached photo" />
              <button type="button" onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ""; }}>Remove</button>
            </div>
          )}
          <div className="tools">
            <input ref={fileInput} type="file" accept="image/*" hidden
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setImageUrl(""); setShowLink(false); }} />
            <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>Attach</button>
            <button type="button" disabled={busy} aria-pressed={showLink}
              onClick={() => { setShowLink(!showLink); setImageUrl(""); }}>Link</button>
            <button className="create" disabled={busy || !draft.trim()}>Create</button>
          </div>
        </form>
      </div>
    </main>
  );
}
