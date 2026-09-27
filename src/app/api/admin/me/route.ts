import { NextResponse } from "next/server";
import { apiError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";

export async function GET() {
  try {
    return NextResponse.json(await requirePlatformAdmin());
  } catch (error) {
    return apiError(error);
  }
}
