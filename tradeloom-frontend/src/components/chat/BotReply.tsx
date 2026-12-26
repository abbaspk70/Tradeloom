import { Fragment } from 'react';
import { replyBlocks, type ReplyInline } from './chat-reply-format';

function Inline({ parts }: { parts: ReplyInline[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.kind === 'text' ? (
          <Fragment key={index}>{part.text}</Fragment>
        ) : part.kind === 'bold' ? (
          <strong key={index} className="font-semibold">
            <Inline parts={part.children} />
          </strong>
        ) : (
          <a key={index} href={part.href} title={part.href} target="_blank" rel="noopener noreferrer" className="underline">
            {part.label}
          </a>
        ),
      )}
    </>
  );
}

/** The bot's reply formatted as the widget shows it to visitors (chat-reply-format.ts) */
export function BotReply({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 [overflow-wrap:anywhere]">
      {replyBlocks(text).map((block, index) =>
        block.kind === 'p' ? (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                <Inline parts={line} />
              </Fragment>
            ))}
          </p>
        ) : block.kind === 'ul' ? (
          <ul key={index} className="list-disc space-y-0.5 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <Inline parts={item} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={index} className="list-decimal space-y-0.5 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <Inline parts={item} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
