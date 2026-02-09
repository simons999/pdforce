import { cn } from '@/lib/utils';
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface Props {
  role: 'user' | 'assistant';
  content: string;
}

export function ChatMessageBubble({ role, content }: Props) {
  const isUser = role === 'user';

  return (
    <div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed',
          isUser
            ? 'bg-primary text-primary-foreground rounded-br-sm'
            : 'bg-secondary text-secondary-foreground rounded-bl-sm'
        )}
      >
        <MarkdownContent content={content} />
      </div>
    </div>
  );
}

function MarkdownContent({ content }: { content: string }) {
  // Split on code blocks
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2">
      {parts.map((part, i) => {
        if (part.startsWith('```')) {
          const lines = part.slice(3, -3).split('\n');
          const lang = lines[0]?.trim() || '';
          const code = (lang ? lines.slice(1) : lines).join('\n').trim();
          return <CodeBlock key={i} code={code} />;
        }
        return <InlineMarkdown key={i} text={part} />;
      })}
    </div>
  );
}

function InlineMarkdown({ text }: { text: string }) {
  // Basic markdown: **bold**, `code`, bullet points, links
  const html = text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.*?)`/g, '<code class="bg-muted px-1 py-0.5 rounded text-xs font-mono">$1</code>')
    .replace(/\n• /g, '\n<br/>• ')
    .replace(/\n/g, '<br/>');

  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group rounded-md bg-sidebar-background text-sidebar-foreground overflow-hidden">
      <button
        onClick={copy}
        className="absolute top-1.5 right-1.5 h-6 w-6 flex items-center justify-center rounded bg-sidebar-accent opacity-0 group-hover:opacity-100 transition-opacity"
        title="Copy"
      >
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      </button>
      <pre className="p-3 text-xs overflow-x-auto font-mono whitespace-pre-wrap">{code}</pre>
    </div>
  );
}
