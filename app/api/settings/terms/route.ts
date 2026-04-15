import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getTermsAndConditions, saveTermsAndConditions } from "@/lib/terms";

export async function GET() {
  const terms = await getTermsAndConditions();
  return NextResponse.json(terms);
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const content = String(body?.content ?? "").trim();

  if (!content) {
    return NextResponse.json({ error: "Terms and conditions content is required." }, { status: 400 });
  }

  if (content.length > 50000) {
    return NextResponse.json({ error: "Terms and conditions content is too long." }, { status: 400 });
  }

  const saved = await saveTermsAndConditions({
    content,
    updatedBy: session.id,
  });

  return NextResponse.json({ ok: true, ...saved });
}
