import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { CarryError, carryParcelRequest } from "@/lib/parcel-carry";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  try {
    const { id } = await params;
    const { booking, reused } = await carryParcelRequest(session, id);
    return NextResponse.json(
      { booking, reused },
      { status: reused ? 200 : 201 }
    );
  } catch (error) {
    if (error instanceof CarryError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    if (
      typeof error === "object" &&
      error &&
      "code" in error &&
      (error as { code: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Une proposition existe déjà pour ce voyage." },
        { status: 409 }
      );
    }
    console.error(error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
