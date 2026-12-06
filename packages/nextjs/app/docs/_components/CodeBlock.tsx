"use client";

import { useState } from "react";
import { CheckIcon, DocumentDuplicateIcon } from "@heroicons/react/24/outline";

/** A terminal-style code frame with a copy button. */
export const CodeBlock = ({ title, code }: { title: string; code: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked: the text is still selectable
    }
  };
  return (
    <div className="app-frame min-w-0">
      <div className="app-frame__bar">
        <span className="app-frame__dot" />
        <span className="app-frame__dot" />
        <span className="app-frame__dot" />
        <span className="ml-2">{title}</span>
        <button
          type="button"
          onClick={copy}
          className="ml-auto flex min-h-8 items-center gap-1 rounded px-2 text-xs text-base-content/60 transition-colors hover:text-base-content"
          aria-label={`Copy ${title}`}
        >
          {copied ? (
            <CheckIcon className="h-4 w-4" aria-hidden />
          ) : (
            <DocumentDuplicateIcon className="h-4 w-4" aria-hidden />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="mono m-0 overflow-x-auto whitespace-pre-wrap break-words p-5 text-xs leading-relaxed">{code}</pre>
    </div>
  );
};
