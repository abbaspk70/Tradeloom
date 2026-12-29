'use client';

import React, { useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useTranslations } from 'use-intl';
import { useNonce } from '@/contexts/NonceContext';

/** Strip trailing empty block elements and whitespace from HTML content. */
export function stripTrailingEmptyBlocks(html: string): string {
  if (!html) return '';
  return html
    .replace(/(\s*(<p>(\s|&nbsp;|<br\s*\/?>)*<\/p>))+\s*$/gi, '')
    .replace(/(\s*<br\s*\/?>)+\s*$/gi, '')
    .trim();
}

interface ToolbarButtonProps {
  onClick: () => void;
  isActive?: boolean;
  title: string;
  children: React.ReactNode;
}

function ToolbarButton({ onClick, isActive, title, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      // The mouse acts on mousedown so the editor keeps its selection; the keyboard
      // (Enter, Space) sends only a click, whose detail is 0
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      onClick={(e) => {
        if (e.detail === 0) onClick();
      }}
      title={title}
      aria-label={title}
      aria-pressed={isActive ?? false}
      className={`px-2 py-1 rounded text-sm transition-colors ${
        isActive
          ? 'bg-blue-100 text-blue-700 font-medium'
          : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
      }`}
    >
      {children}
    </button>
  );
}

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  minHeight?: number;
  disabled?: boolean;
  className?: string;
  /** The id of the text that names the editor (a contenteditable cannot take `<label for>`) */
  labelledBy?: string;
}

export function RichTextEditor({
  value,
  onChange,
  minHeight = 120,
  disabled = false,
  className = '',
  labelledBy,
}: RichTextEditorProps) {
  const t = useTranslations('ui.editor');
  const nonce = useNonce();
  const editor = useEditor({
    immediatelyRender: false,
    // The editor's own style element needs the page's nonce (src/lib/content-security-policy.ts)
    injectNonce: nonce,
    // StarterKit 3 includes Underline; adding it again registers it twice
    extensions: [StarterKit],
    content: value || '',
    editable: !disabled,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        ...(labelledBy && { 'aria-labelledby': labelledBy }),
      },
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      onChange(html === '<p></p>' ? '' : html);
    },
  });

  // Sync external value changes (e.g. when edit modal opens with existing data)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = editor.getHTML();
    const incoming = value || '';
    const currentNorm = current === '<p></p>' ? '' : current;
    if (incoming !== currentNorm) {
      editor.commands.setContent(incoming || '');
    }
  }, [value, editor]);

  if (!editor) return null;

  return (
    <div
      className={`border border-gray-300 rounded-lg overflow-hidden shadow-sm focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 ${disabled ? 'opacity-60 bg-gray-50' : 'bg-white'} ${className}`}
    >
      {/* Toolbar */}
      <div className="flex items-center flex-wrap gap-0.5 px-2 py-1.5 border-b border-gray-200 bg-gray-50">
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBold().run()}
          isActive={editor.isActive('bold')}
          title={t('bold')}
        >
          <strong>B</strong>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleItalic().run()}
          isActive={editor.isActive('italic')}
          title={t('italic')}
        >
          <em>I</em>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          isActive={editor.isActive('underline')}
          title={t('underline')}
        >
          <span className="underline">U</span>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleStrike().run()}
          isActive={editor.isActive('strike')}
          title={t('strike')}
        >
          <span className="line-through">S</span>
        </ToolbarButton>

        <span className="w-px h-4 bg-gray-300 mx-1 shrink-0" />

        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          isActive={editor.isActive('heading', { level: 2 })}
          title={t('heading2')}
        >
          H2
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          isActive={editor.isActive('heading', { level: 3 })}
          title={t('heading3')}
        >
          H3
        </ToolbarButton>

        <span className="w-px h-4 bg-gray-300 mx-1 shrink-0" />

        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          isActive={editor.isActive('bulletList')}
          title={t('bulletList')}
        >
          {t('bulletListShort')}
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          isActive={editor.isActive('orderedList')}
          title={t('numberedList')}
        >
          {t('numberedListShort')}
        </ToolbarButton>

        <span className="w-px h-4 bg-gray-300 mx-1 shrink-0" />

        <ToolbarButton
          onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          title={t('clearFormatting')}
        >
          {t('clearShort')}
        </ToolbarButton>
      </div>

      {/* Editable content area */}
      <div
        className="rte-content"
        style={{ '--rte-min-height': `${minHeight}px` } as React.CSSProperties}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
