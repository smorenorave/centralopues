import type { Session } from "./session-token";
export function ownRecords(s: Pick<Session, "role" | "appointmentScope">) {
  return s.role !== "ADMIN" && s.appointmentScope === "OWN";
}
export function customerWhere(s: Session) {
  return {businessId:s.businessId,...(ownRecords(s)?{createdById:s.userId}:{})};
}
