import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({ gfm: true, breaks: true });

/** Release notes are untrusted HTML source: parse markdown, then sanitize before inject (same as ChatPage). */
export function renderReleaseNotes(text: string): string {
  return DOMPurify.sanitize(marked.parse(text, { async: false }) as string);
}