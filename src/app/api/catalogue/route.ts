import { NextResponse } from "next/server";
import { getCatalogue, getTheme } from "@/lib/catalogue/reCatalogue";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const skinId = url.searchParams.get("skin") || "re";
  try {
    const catalogue = getCatalogue(skinId);
    const theme = getTheme(skinId);
    return NextResponse.json({ catalogue, theme });
  } catch {
    return NextResponse.json({ error: `Skin '${skinId}' not found` }, { status: 404 });
  }
}
