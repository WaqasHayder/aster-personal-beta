import { NextResponse } from "next/server";
import { destroySession, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteStoredFile } from "@/lib/storage";

export async function DELETE() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const files = await prisma.storedFile.findMany({
      where: { userId: auth.user.id },
      select: { storagePath: true },
    });

    for (const f of files) {
      await deleteStoredFile(f.storagePath).catch(() => {});
    }

    await prisma.user.delete({ where: { id: auth.user.id } });
    await destroySession();

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[settings/account] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete account." },
      { status: 500 }
    );
  }
}
