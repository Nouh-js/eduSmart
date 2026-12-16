import { Fragment, type ReactNode } from 'react';

export function formatDateTimeFr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateFr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function renderInlineTokens(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|_[^_]+_|https?:\/\/[^\s)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('_') && token.endsWith('_')) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (/^https?:\/\//i.test(token)) {
      parts.push(
        <a
          key={key++}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#2563EB] hover:underline break-all"
        >
          {token}
        </a>
      );
    } else {
      parts.push(token);
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function FormattedText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listBuffer: string[] = [];

  const flushList = (keyPrefix: number) => {
    if (listBuffer.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="list-disc pl-5 space-y-1 text-slate-700">
        {listBuffer.map((item, idx) => (
          <li key={idx}>{renderInlineTokens(item)}</li>
        ))}
      </ul>
    );
    listBuffer = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();
    if (line.startsWith('- ') || line.startsWith('* ')) {
      listBuffer.push(line.slice(2).trim());
      return;
    }
    flushList(index);

    if (!line.trim()) {
      blocks.push(<div key={`sp-${index}`} className="h-2" />);
    } else if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={`h-${index}`} className="text-sm font-display font-bold text-slate-900 pt-1">
          {renderInlineTokens(line.slice(4))}
        </h4>
      );
    } else {
      blocks.push(
        <p key={`p-${index}`} className="text-slate-700 leading-relaxed">
          {renderInlineTokens(line).map((node, i) => (
            <Fragment key={i}>{node}</Fragment>
          ))}
        </p>
      );
    }
  });
  flushList(lines.length + 1);

  return <div className="space-y-1 text-xs">{blocks}</div>;
}
