import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e?: React.FormEvent) => void;
  isLoading?: boolean;
  placeholder?: string;
  disabled?: boolean;
}

function autoGrowTextarea(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

export const Composer = ({
  value,
  onChange,
  onSubmit,
  isLoading = false,
  placeholder,
  disabled = false,
}: ComposerProps) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [isSingleLine, setIsSingleLine] = useState(true);
  const canSend = !isLoading && !disabled && value.trim().length > 0;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    autoGrowTextarea(el);
    setIsSingleLine(!value.includes("\n") && el.scrollHeight <= 40);
  }, [value]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    onSubmit(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSubmit();
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        "relative w-full flex bg-white/85 dark:bg-gray-800/75 backdrop-blur-sm pl-6 pr-2.5 py-2.5 min-h-16 shadow-ink transition-[transform,_box-shadow] duration-300 focus-within:shadow-ink-lift focus-within:scale-[1.02]",
        isSingleLine ? "items-center rounded-full" : "items-end rounded-3xl"
      )}
      data-testid="chat-form"
    >
      <textarea
        ref={textareaRef}
        data-testid="prompt-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        rows={1}
        disabled={isLoading || disabled}
        className="flex-1 min-w-0 max-h-36 resize-none bg-transparent border-0 p-0 text-base md:text-base font-sans text-black/80 placeholder:text-black/50 dark:text-white/80 dark:placeholder:text-white/50 focus:outline-none focus:ring-0 leading-normal"
      />
      <button
        type="submit"
        data-testid="send"
        aria-label="Send"
        disabled={!canSend}
        className={cn(
          "w-11 h-11 min-w-[2.75rem] rounded-full flex items-center justify-center shrink-0 ml-2 transition-all duration-200",
          "bg-black/80 text-white hover:bg-black",
          "dark:bg-white/90 dark:text-black dark:hover:bg-white",
          "disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-black/80 dark:disabled:hover:bg-white/90"
        )}
      >
        <ArrowUp className="w-5 h-5" strokeWidth={2.25} aria-hidden="true" />
      </button>
    </form>
  );
};
