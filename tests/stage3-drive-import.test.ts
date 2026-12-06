import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  DOCX_MIME_TYPE,
  DriveClientError,
  GOOGLE_DOC_MIME_TYPE,
  GoogleDriveClient,
  extractDriveIdFromInput,
  isGoogleDocMimeType,
  isSupportedDriveMimeType,
  normalizeImportedFilename,
  validateFilenameExtension,
} from "../src/lib/drive/client";
import { decryptTokenSecret, encryptTokenSecret } from "../src/lib/drive/crypto";
import { createPkcePair } from "../src/lib/drive/oauth";
import {
  computeSha256Hex,
  importDriveDocumentsBatch,
  importSingleDriveDocument,
  verifyBinaryMagicBytes,
  type ExistingSourceRecord,
  type StorageInsertPort,
} from "../src/lib/ingestion/import-service";
import { checkRateLimit, resetRateLimitsForTests } from "../src/lib/rate-limit";
import {
  normalizeSectionSourceRefs,
  sanitizeClinicalHtml,
} from "../src/lib/sanitize";
import { canAccessStudio, canEditEntry, canManageUsers } from "../src/lib/types";
import { SEED_ENTRIES } from "../src/lib/seed-data";
import type { DriveItem } from "../src/lib/drive/types";
import type { SourceMimeType } from "../src/lib/types";

const TEST_ROOT_FOLDER = "rootFolder12345";

const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n%Pashu Ayurveda test pdf content\n",
  "utf8"
);
const DOCX_BYTES = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from("mock-docx-zip-payload", "utf8"),
]);

function makeMockStore(overrides?: Partial<StorageInsertPort>) {
  const rows: ExistingSourceRecord[] = [];
  const storageObjects = new Map<string, Buffer>();
  const auditLogs: Array<{ action: string; targetId: string }> = [];

  const store: StorageInsertPort = {
    async findByDriveFileId(driveFileId) {
      return rows.find((r) => r.drive_file_id === driveFileId) ?? null;
    },
    async findActiveByChecksum(checksum) {
      return (
        rows.find(
          (r) => r.checksum === checksum && r.processing_status !== "archived"
        ) ?? null
      );
    },
    async hasArchivedChecksum(checksum) {
      return rows.some(
        (r) => r.checksum === checksum && r.processing_status === "archived"
      );
    },
    async uploadBinary({ path, buffer }) {
      storageObjects.set(path, buffer);
      return { error: null };
    },
    async removeBinary(path) {
      storageObjects.delete(path);
    },
    async insertSourceDocument(row) {
      const dupDrive = rows.find((r) => r.drive_file_id === row.drive_file_id);
      const dupChecksum = rows.find(
        (r) => r.checksum === row.checksum && r.processing_status !== "archived"
      );
      if (dupDrive || dupChecksum) {
        return {
          id: null,
          errorCode: "23505",
          errorMessage: "duplicate key value violates unique constraint",
        };
      }
      const id = crypto.randomUUID();
      rows.push({
        id,
        filename: row.filename,
        drive_file_id: row.drive_file_id,
        checksum: row.checksum,
        processing_status: row.processing_status,
        storage_path: row.storage_path,
      });
      return { id };
    },
    async writeAuditLog(params) {
      auditLogs.push({ action: params.action, targetId: params.targetId });
    },
    ...overrides,
  };

  return { store, rows, storageObjects, auditLogs };
}

function makeDriveFetchMock(
  items: Record<string, DriveItem>,
  binaries: Record<string, Buffer>,
  requestedUrls?: string[]
) {
  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    requestedUrls?.push(url);

    if (url.includes("/export?")) {
      const match = url.match(/\/files\/([^/]+)\/export/);
      const id = match ? decodeURIComponent(match[1]) : "";
      const buf = binaries[id];
      if (!buf) return new Response("Not Found", { status: 404 });
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: { "Content-Length": String(buf.length) },
      });
    }

    if (url.includes("alt=media")) {
      const match = url.match(/\/files\/([^?]+)/);
      const id = match ? decodeURIComponent(match[1]) : "";
      const buf = binaries[id];
      if (!buf) return new Response("Not Found", { status: 404 });
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: { "Content-Length": String(buf.length) },
      });
    }

    if (url.includes("/files?")) {
      const visible = Object.values(items).filter((i) => !i.trashed);
      return new Response(
        JSON.stringify({ files: visible, nextPageToken: null }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const itemMatch = url.match(/\/files\/([^?]+)/);
    if (itemMatch) {
      const id = decodeURIComponent(itemMatch[1]);
      const item = items[id];
      if (!item) return new Response("Not Found", { status: 404 });
      return new Response(JSON.stringify(item), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response("Not Found", { status: 404 });
  };

  return new GoogleDriveClient({
    accessToken: "mock-oauth-access-token",
    rootFolderId: TEST_ROOT_FOLDER,
    maxFileSizeBytes: 5 * 1024 * 1024,
    maxFileSizeMb: 5,
    fetchImpl: mockFetch,
  });
}

test("0. OAuth PKCE generation, AES-256-GCM token encryption, and folder URL parsing", () => {
  const pkce = createPkcePair();
  assert.ok(pkce.state.length >= 32);
  assert.ok(pkce.codeVerifier.length >= 32);
  assert.ok(pkce.codeChallenge.length >= 32);

  const secret = "test-encryption-passphrase-for-ci";
  const encrypted = encryptTokenSecret("1//0gRefreshTokenExample", secret);
  assert.ok(encrypted.startsWith("v1:"));
  assert.equal(decryptTokenSecret(encrypted, secret), "1//0gRefreshTokenExample");

  assert.equal(
    extractDriveIdFromInput(
      "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv?usp=sharing"
    ),
    "1AbCdEfGhIjKlMnOpQrStUv"
  );
  assert.equal(extractDriveIdFromInput("1AbCdEfGhIjKlMnOpQrStUv"), "1AbCdEfGhIjKlMnOpQrStUv");
  assert.equal(extractDriveIdFromInput("bad"), null);
});

test("1 & 2. Designated folder verification and folder restriction enforcement", async () => {
  const drive = makeDriveFetchMock(
    {
      [TEST_ROOT_FOLDER]: {
        id: TEST_ROOT_FOLDER,
        name: "Pashu Ayurveda Sources",
        mimeType: "application/vnd.google-apps.folder",
        size: 0,
        modifiedTime: "2026-12-01T10:00:00Z",
        webViewLink: "",
        parents: [],
        trashed: false,
      },
      subFolder001: {
        id: "subFolder001",
        name: "Cattle Monographs",
        mimeType: "application/vnd.google-apps.folder",
        size: 0,
        modifiedTime: "2026-12-01T10:00:00Z",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
      outsideFile01: {
        id: "outsideFile01",
        name: "Secret_Outside.pdf",
        mimeType: "application/pdf",
        size: 100,
        modifiedTime: "2026-12-01T10:00:00Z",
        webViewLink: "",
        parents: ["anotherRoot999"],
        trashed: false,
      },
    },
    {}
  );

  const verified = await drive.verifyDesignatedFolder(TEST_ROOT_FOLDER);
  assert.equal(verified.name, "Pashu Ayurveda Sources");

  const subfolder = await drive.assertInsideConfiguredFolder("subFolder001");
  assert.equal(subfolder.id, "subFolder001");

  await assert.rejects(
    () => drive.assertInsideConfiguredFolder("outsideFile01"),
    (err: unknown) =>
      err instanceof DriveClientError && err.code === "DRIVE_OUTSIDE_ROOT"
  );
});

test("3 & 4. PDF and DOCX import succeed with SHA-256 checksum, private storage path, and audit log", async () => {
  const drive = makeDriveFetchMock(
    {
      pdfFile12345: {
        id: "pdfFile12345",
        name: "Mastitis Protocol.pdf",
        mimeType: "application/pdf",
        size: PDF_BYTES.length,
        modifiedTime: "2026-12-01T10:00:00Z",
        webViewLink: "https://drive.google.com/file/d/pdfFile12345/view",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
      docxFile1234: {
        id: "docxFile1234",
        name: "Bloat_Notes.docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size: DOCX_BYTES.length,
        modifiedTime: "2026-12-01T10:00:00Z",
        webViewLink: "https://drive.google.com/file/d/docxFile1234/view",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
    },
    {
      pdfFile12345: PDF_BYTES,
      docxFile1234: DOCX_BYTES,
    }
  );

  const { store, rows, storageObjects, auditLogs } = makeMockStore();
  const results = await importDriveDocumentsBatch({
    fileIds: ["pdfFile12345", "docxFile1234"],
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store,
  });

  assert.equal(results.length, 2);
  assert.equal(results[0].outcome, "imported");
  assert.equal(results[1].outcome, "imported");
  assert.equal(rows.length, 2);
  assert.equal(storageObjects.size, 2);
  assert.equal(results[0].checksum, computeSha256Hex(PDF_BYTES));
  assert.equal(results[1].checksum, computeSha256Hex(DOCX_BYTES));
  assert.equal(auditLogs.length, 2);
});

test("5. Rejects unsupported MIME types, extension mismatches, bad magic bytes, and oversized files", async () => {
  const drive = makeDriveFetchMock(
    {
      gsheetFile12: {
        id: "gsheetFile12",
        name: "Budget_Sheet",
        mimeType: "application/vnd.google-apps.spreadsheet",
        size: 100,
        modifiedTime: "",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
      fakePdfFile1: {
        id: "fakePdfFile1",
        name: "NotReally.pdf",
        mimeType: "application/pdf",
        size: 32,
        modifiedTime: "",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
      hugePdfFile1: {
        id: "hugePdfFile1",
        name: "Huge.pdf",
        mimeType: "application/pdf",
        size: 20 * 1024 * 1024,
        modifiedTime: "",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
    },
    {
      fakePdfFile1: Buffer.from("<html>not a pdf</html>", "utf8"),
    }
  );

  assert.equal(isSupportedDriveMimeType("text/plain"), false);
  assert.equal(
    validateFilenameExtension("wrong.txt", "application/pdf" as SourceMimeType),
    false
  );
  assert.equal(
    verifyBinaryMagicBytes(Buffer.from("plain"), "application/pdf"),
    false
  );

  const { store, storageObjects } = makeMockStore();
  const res = await importDriveDocumentsBatch({
    fileIds: ["gsheetFile12", "fakePdfFile1", "hugePdfFile1"],
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store,
  });

  assert.deepEqual(
    res.map((r) => r.outcome),
    ["rejected", "rejected", "rejected"]
  );
  assert.equal(storageObjects.size, 0);
});

test("6. Duplicate detection handles same Drive ID, matching active checksum, and archived records safely", async () => {
  const drive = makeDriveFetchMock(
    {
      pdfFile12345: {
        id: "pdfFile12345",
        name: "Mastitis.pdf",
        mimeType: "application/pdf",
        size: PDF_BYTES.length,
        modifiedTime: "",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
      pdfCopy99999: {
        id: "pdfCopy99999",
        name: "Mastitis_Copy.pdf",
        mimeType: "application/pdf",
        size: PDF_BYTES.length,
        modifiedTime: "",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
      archivedDrive1: {
        id: "archivedDrive1",
        name: "Archived_Old.pdf",
        mimeType: "application/pdf",
        size: PDF_BYTES.length,
        modifiedTime: "",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
    },
    {
      pdfFile12345: PDF_BYTES,
      pdfCopy99999: PDF_BYTES,
      archivedDrive1: PDF_BYTES,
    }
  );

  const { store, rows, storageObjects } = makeMockStore();
  rows.push({
    id: "archived-row-1",
    filename: "Archived_Old.pdf",
    drive_file_id: "archivedDrive1",
    checksum: computeSha256Hex(DOCX_BYTES),
    processing_status: "archived",
    storage_path: "drive/archivedDrive1/old.pdf",
  });

  const first = await importSingleDriveDocument({
    driveFileId: "pdfFile12345",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store,
  });
  assert.equal(first.outcome, "imported");

  const dupId = await importSingleDriveDocument({
    driveFileId: "pdfFile12345",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store,
  });
  assert.equal(dupId.outcome, "duplicate_drive_id");

  const dupChecksum = await importSingleDriveDocument({
    driveFileId: "pdfCopy99999",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store,
  });
  assert.equal(dupChecksum.outcome, "duplicate_checksum");

  const archivedConflict = await importSingleDriveDocument({
    driveFileId: "archivedDrive1",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store,
  });
  assert.equal(archivedConflict.outcome, "archived_exists");
  assert.equal(storageObjects.size, 1);
});

test("7, 8 & 9. Concurrent DB unique constraint (23505), storage upload failure, and DB insert failure cleanup orphans", async () => {
  const drive = makeDriveFetchMock(
    {
      raceFile1234: {
        id: "raceFile1234",
        name: "Race.pdf",
        mimeType: "application/pdf",
        size: PDF_BYTES.length,
        modifiedTime: "",
        webViewLink: "",
        parents: [TEST_ROOT_FOLDER],
        trashed: false,
      },
    },
    { raceFile1234: PDF_BYTES }
  );

  const concurrent = makeMockStore({
    async insertSourceDocument() {
      return {
        id: null,
        errorCode: "23505",
        errorMessage: "duplicate key value violates unique constraint",
      };
    },
  });
  const resConcurrent = await importSingleDriveDocument({
    driveFileId: "raceFile1234",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store: concurrent.store,
  });
  assert.equal(resConcurrent.outcome, "duplicate_checksum");
  assert.equal(concurrent.storageObjects.size, 0);

  const uploadFail = makeMockStore({
    async uploadBinary() {
      return { error: "Bucket quota exceeded" };
    },
  });
  const resUploadFail = await importSingleDriveDocument({
    driveFileId: "raceFile1234",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store: uploadFail.store,
  });
  assert.equal(resUploadFail.outcome, "failed");
  assert.equal(uploadFail.rows.length, 0);

  const dbFail = makeMockStore({
    async insertSourceDocument() {
      return { id: null, errorCode: "42501", errorMessage: "permission denied" };
    },
  });
  const resDbFail = await importSingleDriveDocument({
    driveFileId: "raceFile1234",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store: dbFail.store,
  });
  assert.equal(resDbFail.outcome, "failed");
  assert.equal(dbFail.storageObjects.size, 0);
});

test("10 & 11. RBAC guards, rate limiting, provenance normalization, and existing seed integrity", () => {
  resetRateLimitsForTests();
  assert.equal(canManageUsers("user"), false);
  assert.equal(canManageUsers("admin"), true);
  assert.equal(canAccessStudio("user"), false);
  assert.equal(canEditEntry("user", SEED_ENTRIES[0]), false);

  for (let i = 0; i < 3; i++) {
    assert.equal(
      checkRateLimit({ key: "test_import:u1", maxRequests: 3, windowMs: 60_000 })
        .allowed,
      true
    );
  }
  const blocked = checkRateLimit({
    key: "test_import:u1",
    maxRequests: 3,
    windowMs: 60_000,
  });
  assert.equal(blocked.allowed, false);

  const normalized = normalizeSectionSourceRefs([
    {
      source_document_id: "doc-1",
      document_title: "Compendium.pdf",
      page_numbers: [4, 5, -1],
      page_range: "pp. 4–5",
    },
    { source_document_id: "", document_title: "Invalid" },
  ]);
  assert.equal(normalized?.length, 1);
  assert.deepEqual(normalized?.[0].page_numbers, [4, 5]);

  assert.equal(
    sanitizeClinicalHtml('<p onclick="alert(1)">Safe</p><script>bad()</script>'),
    "<p>Safe</p>"
  );
  assert.equal(SEED_ENTRIES.length, 9);
});

test("12. Native Google Docs list, export as DOCX, and import with normalized .docx metadata", async () => {
  assert.equal(isSupportedDriveMimeType(GOOGLE_DOC_MIME_TYPE), true);
  assert.equal(isGoogleDocMimeType(GOOGLE_DOC_MIME_TYPE), true);
  assert.equal(
    normalizeImportedFilename("1. Introduction to Ayurveda", GOOGLE_DOC_MIME_TYPE),
    "1. Introduction to Ayurveda.docx"
  );
  assert.equal(
    normalizeImportedFilename("AlreadyNamed.DOCX", GOOGLE_DOC_MIME_TYPE),
    "AlreadyNamed.DOCX"
  );

  const requestedUrls: string[] = [];
  const items: Record<string, DriveItem> = {
    [TEST_ROOT_FOLDER]: {
      id: TEST_ROOT_FOLDER,
      name: "study material new",
      mimeType: "application/vnd.google-apps.folder",
      parents: [],
      size: 0,
      modifiedTime: "2026-12-06T00:00:00Z",
      webViewLink: "https://drive.google.com/drive/folders/root",
      trashed: false,
    },
    gdocIntro1234: {
      id: "gdocIntro1234",
      name: "1. Introduction to Ayurveda",
      mimeType: GOOGLE_DOC_MIME_TYPE,
      parents: [TEST_ROOT_FOLDER],
      size: 0,
      modifiedTime: "2026-12-06T00:00:00Z",
      webViewLink: "https://docs.google.com/document/d/gdocIntro1234/edit",
      trashed: false,
    },
  };

  const drive = makeDriveFetchMock(
    items,
    { gdocIntro1234: DOCX_BYTES },
    requestedUrls
  );

  const listed = await drive.listFolderContents({ folderId: TEST_ROOT_FOLDER });
  assert.equal(listed.rawFiles.length, 1);
  assert.equal(listed.rawFiles[0].mimeType, GOOGLE_DOC_MIME_TYPE);

  const listUrl = requestedUrls.find((u) => u.includes("/files?"));
  assert.ok(listUrl?.includes(encodeURIComponent(GOOGLE_DOC_MIME_TYPE)));
  assert.ok(listUrl?.includes("pageSize=100"));

  const recordedInserts: Array<{ filename: string; mime_type: SourceMimeType }> = [];
  const mock = makeMockStore({
    async insertSourceDocument(row) {
      recordedInserts.push({
        filename: row.filename,
        mime_type: row.mime_type,
      });
      const id = crypto.randomUUID();
      return { id };
    },
  });

  const imported = await importSingleDriveDocument({
    driveFileId: "gdocIntro1234",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    drive,
    store: mock.store,
  });

  assert.equal(imported.outcome, "imported");
  assert.equal(imported.filename, "1. Introduction to Ayurveda.docx");
  assert.equal(recordedInserts.length, 1);
  assert.deepEqual(recordedInserts[0], {
    filename: "1. Introduction to Ayurveda.docx",
    mime_type: DOCX_MIME_TYPE,
  });
  assert.ok(
    requestedUrls.some(
      (u) =>
        u.includes("/files/gdocIntro1234/export?") &&
        u.includes(encodeURIComponent(DOCX_MIME_TYPE))
    )
  );
});

test("13. Drive folder listing forwards pageToken and preserves nextPageToken across pages", async () => {
  const rootMeta: DriveItem = {
    id: TEST_ROOT_FOLDER,
    name: "study material new",
    mimeType: "application/vnd.google-apps.folder",
    parents: [],
    size: 0,
    modifiedTime: "2026-12-06T00:00:00Z",
    webViewLink: "https://drive.google.com/drive/folders/root",
    trashed: false,
  };
  const allDocs: DriveItem[] = [
    {
      id: "docPageItem01",
      name: "Doc 1",
      mimeType: GOOGLE_DOC_MIME_TYPE,
      parents: [TEST_ROOT_FOLDER],
      size: 0,
      modifiedTime: "2026-12-06T00:00:00Z",
      webViewLink: "https://docs.google.com/document/d/docPageItem01/edit",
      trashed: false,
    },
    {
      id: "docPageItem02",
      name: "Doc 2",
      mimeType: GOOGLE_DOC_MIME_TYPE,
      parents: [TEST_ROOT_FOLDER],
      size: 0,
      modifiedTime: "2026-12-06T00:00:00Z",
      webViewLink: "https://docs.google.com/document/d/docPageItem02/edit",
      trashed: false,
    },
    {
      id: "docPageItem03",
      name: "Doc 3.pdf",
      mimeType: "application/pdf",
      parents: [TEST_ROOT_FOLDER],
      size: 120,
      modifiedTime: "2026-12-06T00:00:00Z",
      webViewLink: "https://drive.google.com/file/d/docPageItem03/view",
      trashed: false,
    },
  ];

  const drive = new GoogleDriveClient({
    accessToken: "mock-oauth-access-token",
    rootFolderId: TEST_ROOT_FOLDER,
    maxFileSizeBytes: 5 * 1024 * 1024,
    maxFileSizeMb: 5,
    fetchImpl: async (input) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      if (url.pathname.endsWith(`/files/${TEST_ROOT_FOLDER}`)) {
        return new Response(JSON.stringify(rootMeta), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname.endsWith("/files")) {
        const size = Number(url.searchParams.get("pageSize") ?? "100");
        const offset = Number(url.searchParams.get("pageToken") ?? "0");
        const slice = allDocs.slice(offset, offset + size);
        const nextOffset = offset + size;
        return new Response(
          JSON.stringify({
            files: slice,
            nextPageToken: nextOffset < allDocs.length ? String(nextOffset) : null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    },
  });

  const p1 = await drive.listFolderContents({
    folderId: TEST_ROOT_FOLDER,
    pageSize: 2,
  });
  assert.equal(p1.rawFiles.length, 2);
  assert.equal(p1.nextPageToken, "2");

  const p2 = await drive.listFolderContents({
    folderId: TEST_ROOT_FOLDER,
    pageSize: 2,
    pageToken: p1.nextPageToken ?? undefined,
  });
  assert.equal(p2.rawFiles.length, 1);
  assert.equal(p2.rawFiles[0].id, "docPageItem03");
  assert.equal(p2.nextPageToken, null);
});
