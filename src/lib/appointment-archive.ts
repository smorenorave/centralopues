import { effectiveSeconds } from './appointment-rules';
import { AppError } from './app-error';

type ArchiveTarget = { status: string; version: number; activeSeconds: number; activeSince: Date | null; hidden: boolean };

export function appointmentArchiveChange(role: string, appointment: ArchiveTarget, version: number, restore: boolean, now = new Date()) {
  if (role !== 'ADMIN') throw new AppError('Solo un administrador puede eliminar o recuperar citas de la agenda.', 403);
  if (appointment.version !== version) throw new AppError('La cita cambió. Actualiza la agenda.', 409);
  if (restore) {
    if (appointment.status !== 'ARCHIVED') throw new AppError('Solo puedes recuperar citas archivadas.', 422);
  } else if (appointment.hidden || appointment.status === 'ARCHIVED') {
    throw new AppError('La cita ya está eliminada de la agenda.', 409);
  } else if (!['SCHEDULED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(appointment.status)) {
    throw new AppError('La cita no admite esta operación.', 422);
  }
  // Completed sessions must continue to count as consumed in their purchased bond.
  const completed = !restore && appointment.status === 'COMPLETED';
  return {
    status: restore ? 'CANCELLED' : completed ? 'COMPLETED' : 'ARCHIVED',
    action: restore ? 'RESTORED' : completed ? 'HIDDEN_FROM_AGENDA' : 'ARCHIVED',
    activeSeconds: effectiveSeconds(appointment.activeSeconds, appointment.activeSince, now),
    activeSince: null,
  };
}
