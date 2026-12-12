import { AppError } from "./app-error";
import { consentAlert } from "./consent-rules";

type AttentionItem = {
  id: string;
  complete: boolean;
  procedure: { completedAt: Date | string | null } | null;
};

export function attentionStartItems<T extends AttentionItem>(items: T[], status: string, itemId?: string): T[] {
  // Starting one service also starts the appointment's clock. Every document
  // must therefore be complete before starting or resuming any attention.
  if (items.some(item => !item.complete)) throw new AppError(consentAlert, 409, "CONSENT_REQUIRED");
  const eligible = itemId
    ? items.filter(item => item.id === itemId)
    : status === "PAUSED"
      ? items.filter(item => item.procedure && !item.procedure.completedAt)
      : items;
  if (!eligible.length) throw new AppError("No hay procedimientos disponibles para iniciar o reanudar.", 409);
  return eligible;
}
