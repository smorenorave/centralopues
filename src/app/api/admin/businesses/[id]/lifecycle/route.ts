import { NextResponse } from "next/server";
import { apiError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { adminBusinessLifecycleSchema } from "@/lib/validators";
import { purgeBusinessNow, restoreBusiness } from "@/lib/business-deletion";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const input = adminBusinessLifecycleSchema.parse(await request.json());
    if (input.action === "RESTORE") {
      await restoreBusiness({ businessId: id, platformAdminId: admin.adminId, confirmationName: input.confirmationName });
      return NextResponse.json({ ok: true, message: "Negocio restaurado correctamente." });
    }
    await purgeBusinessNow({ businessId: id, platformAdminId: admin.adminId, confirmationName: input.confirmationName });
    return NextResponse.json({ ok: true, message: "Negocio eliminado definitivamente." });
  } catch (error) {
    return apiError(error);
  }
}
