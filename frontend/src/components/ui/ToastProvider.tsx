"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";

type ToastMessage = { id: number; text: string; tone: "success" | "error" };
type ToastApi = { showToast: (text: string, tone?: ToastMessage["tone"]) => void };
const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<ToastMessage[]>([]);
  const showToast = useCallback((text: string, tone: ToastMessage["tone"] = "success") => {
    const id = Date.now() + Math.random();
    setMessages((current) => [...current, { id, text, tone }]);
    window.setTimeout(() => setMessages((current) => current.filter((message) => message.id !== id)), 4000);
  }, []);
  const value = useMemo(() => ({ showToast }), [showToast]);
  return <ToastContext.Provider value={value}>{children}<div className="toast-stack" aria-live="polite">{messages.map((message) => <div className={`toast toast-${message.tone}`} key={message.id}>{message.tone === "success" ? <CheckCircle2 size={17} /> : <XCircle size={17} />}<span>{message.text}</span><button type="button" onClick={() => setMessages((current) => current.filter((item) => item.id !== message.id))} aria-label="Dismiss notification"><X size={15} /></button></div>)}</div></ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
