import { createContext, useContext } from "react";

export type NotifySeverity = "success" | "error" | "info" | "warning";

export const NotifierContext = createContext<((message: string, severity?: NotifySeverity) => void) | null>(null);

// Shows a short message at the bottom of the screen.
export const useNotify = () => {
  const notify = useContext(NotifierContext);
  if (!notify) throw new Error("useNotify must be used inside <NotifierProvider>");
  return notify;
};
