import { useState, useRef, useEffect } from 'react';
import { Sparkles, X, Minus, Trash2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useChatStore } from '@/stores/useChatStore';
import { ChatMessageBubble } from './ChatMessageBubble';
import { buildAssistantContext, getSuggestionsForPage, mockAssistantResponse } from '@/lib/assistantContext';
import { useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';

const WELCOME_MESSAGE = `👋 Hi! I'm your PDForce assistant. I can:

• **Answer questions about your data** — "How many companies have negative equity?"
• **Check pipeline status** — "Did any extractions fail for fintech companies?"
• **Explain errors** — "What does the balance sheet identity check do?"
• **Find specific data** — "What's Klarna's revenue in 2021?"
• **Generate fix prompts** — "Create a Claude Code prompt to fix the validation timeout issue"

Try asking something!`;

export function ChatWidget() {
  const { isOpen, messages, isLoading, toggleOpen, setOpen, addMessage, clearMessages, setLoading, errors } =
    useChatStore();
  const location = useLocation();
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const suggestions = getSuggestionsForPage(location.pathname);
  const hasErrors = errors.length > 0;

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isLoading]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    setInput('');
    addMessage('user', trimmed);
    setLoading(true);

    try {
      const ctx = buildAssistantContext(location.pathname);
      const reply = await mockAssistantResponse(trimmed, ctx);
      addMessage('assistant', reply);
    } catch {
      addMessage('assistant', 'Sorry, something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={toggleOpen}
        className="fixed bottom-6 right-6 z-50 h-12 w-12 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center hover:bg-primary/90 transition-all animate-in fade-in-0 zoom-in-95"
      >
        <Sparkles className="h-5 w-5" />
        {hasErrors && (
          <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-destructive" />
        )}
      </button>
    );
  }

  const allMessages =
    messages.length === 0
      ? [{ id: 'welcome', role: 'assistant' as const, content: WELCOME_MESSAGE, timestamp: '' }]
      : messages;

  return (
    <div className="fixed bottom-6 right-6 z-50 w-[min(400px,calc(100vw-3rem))] h-[min(550px,calc(100vh-6rem))] bg-card border border-border rounded-xl shadow-2xl flex flex-col animate-in slide-in-from-bottom-4 fade-in-0 duration-200">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">PDForce Assistant</span>
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={clearMessages} title="Clear chat">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setOpen(false)}>
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setOpen(false)}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {allMessages.map((msg) => (
          <ChatMessageBubble key={msg.id} role={msg.role} content={msg.content} />
        ))}
        {isLoading && (
          <div className="flex items-center gap-1 px-3 py-2">
            <span className="h-2 w-2 rounded-full bg-muted-foreground animate-bounce [animation-delay:0ms]" />
            <span className="h-2 w-2 rounded-full bg-muted-foreground animate-bounce [animation-delay:150ms]" />
            <span className="h-2 w-2 rounded-full bg-muted-foreground animate-bounce [animation-delay:300ms]" />
          </div>
        )}
      </div>

      {/* Suggestion chips */}
      {messages.length === 0 && (
        <div className="px-4 pb-2 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              onClick={() => send(s)}
              className="text-xs px-2.5 py-1 rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="px-3 pb-3 pt-1 border-t border-border shrink-0">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder="Ask about your data, errors, or anything..."
            className="flex-1 resize-none bg-secondary rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring max-h-24"
          />
          <Button
            size="icon"
            className="h-9 w-9 shrink-0"
            disabled={!input.trim() || isLoading}
            onClick={() => send(input)}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
