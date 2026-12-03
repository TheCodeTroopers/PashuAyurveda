import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.db
    .from("source_documents")
    .select(
      "id, filename, drive_file_id, drive_web_view_link, mime_type, file_size, checksum, storage_path, page_count, processing_status, uploaded_by, created_at, updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ documents: data ?? [] }, { status: 200 });
}
