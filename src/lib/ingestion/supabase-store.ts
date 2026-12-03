import type { SupabaseClient } from "@supabase/supabase-js";
import {
  SOURCE_DOCUMENTS_BUCKET,
  type ExistingSourceRecord,
  type StorageInsertPort,
} from "./import-service";
import type { SourceMimeType } from "../types";

export function createSupabaseIngestionStore(
  db: SupabaseClient
): StorageInsertPort {
  return {
    async findByDriveFileId(
      driveFileId: string
    ): Promise<ExistingSourceRecord | null> {
      const { data, error } = await db
        .from("source_documents")
        .select(
          "id, filename, drive_file_id, checksum, processing_status, storage_path"
        )
        .eq("drive_file_id", driveFileId)
        .maybeSingle();

      if (error || !data) return null;
      return data as ExistingSourceRecord;
    },

    async findActiveByChecksum(
      checksum: string
    ): Promise<ExistingSourceRecord | null> {
      const { data, error } = await db
        .from("source_documents")
        .select(
          "id, filename, drive_file_id, checksum, processing_status, storage_path"
        )
        .eq("checksum", checksum)
        .neq("processing_status", "archived")
        .maybeSingle();

      if (error || !data) return null;
      return data as ExistingSourceRecord;
    },

    async hasArchivedChecksum(checksum: string): Promise<boolean> {
      const { count } = await db
        .from("source_documents")
        .select("id", { count: "exact", head: true })
        .eq("checksum", checksum)
        .eq("processing_status", "archived");

      return (count ?? 0) > 0;
    },

    async uploadBinary(params: {
      path: string;
      buffer: Buffer;
      contentType: string;
    }): Promise<{ error: string | null }> {
      const { error } = await db.storage
        .from(SOURCE_DOCUMENTS_BUCKET)
        .upload(params.path, params.buffer, {
          contentType: params.contentType,
          upsert: false,
        });

      return { error: error ? error.message : null };
    },

    async removeBinary(path: string): Promise<void> {
      await db.storage.from(SOURCE_DOCUMENTS_BUCKET).remove([path]);
    },

    async insertSourceDocument(row: {
      filename: string;
      drive_file_id: string;
      drive_web_view_link: string;
      mime_type: SourceMimeType;
      file_size: number;
      checksum: string;
      storage_path: string;
      processing_status: "pending";
      uploaded_by: string;
    }) {
      const { data, error } = await db
        .from("source_documents")
        .insert(row)
        .select("id")
        .single();

      if (error) {
        return {
          id: null,
          errorCode: error.code,
          errorMessage: error.message,
        };
      }
      return { id: (data as { id: string }).id };
    },

    async writeAuditLog(params) {
      await db.from("audit_logs").insert({
        actor_id: params.actorId,
        actor_email: params.actorEmail,
        action: params.action,
        target_type: "source_document",
        target_id: params.targetId,
        details: params.details,
      });
    },
  };
}
