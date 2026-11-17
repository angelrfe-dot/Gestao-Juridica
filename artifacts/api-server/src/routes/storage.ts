import { pool } from "@workspace/db";
import { Readable } from "node:stream";
import { Router, type Request } from "express";
import { ObjectNotFoundError, objectStorageService } from "../lib/objectStorage";

const router = Router();
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const allowedContentTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

function errorResponse(message: string, status: number) {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  return error;
}

function safeFileName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/[\\/]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "");
  return name.length > 0 && name.length <= 255 ? name : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function serializeDocument(row: Record<string, any>) {
  return {
    id: row.id,
    client_id: row.client_id,
    document_type: row.document_type,
    title: row.title,
    original_name: row.original_name,
    content_type: row.content_type,
    size_bytes: row.size_bytes,
    download_url: `/api/storage/client-documents/${row.id}`,
    notes: row.notes,
    created_at: row.created_at,
  };
}

async function streamDocument(row: Record<string, any>, req: Request, res: import("express").Response): Promise<void> {
  try {
    const file = await objectStorageService.getObjectEntityFile(row.object_path);
    const response = await objectStorageService.downloadObject(file, 0);
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(row.original_name)}`);
    if (!response.body) {
      res.end();
      return;
    }
    Readable.fromWeb(response.body as ReadableStream<Uint8Array>).pipe(res);
    return;
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Arquivo não encontrado." });
      return;
    }
    req.log.error({ errorName: error instanceof Error ? error.name : "Error" }, "Private document download failed");
    res.status(503).json({ error: "Não foi possível acessar o armazenamento de documentos." });
    return;
  }
}

router.post("/storage/uploads/request-url", async (req, res) => {
  const body = req.body;
  if (!isRecord(body)) throw errorResponse("Dados de envio inválidos.", 422);
  const clientId = Number(body.client_id);
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const documentType = String(body.document_type ?? "");
  const name = safeFileName(body.name);
  const size = Number(body.size);
  const contentType = typeof body.contentType === "string" ? body.contentType.toLowerCase() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() || null : null;
  if (!Number.isSafeInteger(clientId) || clientId < 1) throw errorResponse("Cliente inválido.", 422);
  if (!title || title.length > 180 || !name) throw errorResponse("Informe o nome do documento e o arquivo.", 422);
  if (!["personal", "contract", "power_of_attorney", "other"].includes(documentType)) throw errorResponse("Tipo de documento inválido.", 422);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_SIZE) throw errorResponse("O arquivo deve ter até 25 MB.", 422);
  if (!allowedContentTypes.has(contentType)) throw errorResponse("Formato não permitido. Use PDF, JPG, PNG, WEBP ou DOCX.", 422);
  const exists = await pool.query("SELECT id FROM clients WHERE id = $1", [clientId]);
  if (!exists.rowCount) throw errorResponse("Cliente não encontrado.", 404);

  try {
    const uploadURL = await objectStorageService.getObjectEntityUploadURL();
    const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);
    const result = await pool.query(
      `INSERT INTO client_documents
        (client_id, document_type, title, original_name, content_type, size_bytes, object_path, notes, status, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
       RETURNING id`,
      [clientId, documentType, title, name, contentType, size, objectPath, notes, req.user?.id ?? null],
    );
    res.json({ uploadURL, objectPath, documentId: result.rows[0].id });
  } catch (error) {
    req.log.error({ errorName: error instanceof Error ? error.name : "Error" }, "Private document upload URL could not be created");
    res.status(503).json({ error: "O armazenamento de documentos ainda não está ativado." });
  }
});

router.post("/clients/:id/documents/:documentId/complete", async (req, res) => {
  const clientId = Number(req.params.id);
  const documentId = Number(req.params.documentId);
  if (!Number.isSafeInteger(clientId) || clientId < 1 || !Number.isSafeInteger(documentId) || documentId < 1) {
    throw errorResponse("Identificador inválido.", 400);
  }
  const result = await pool.query(
    "SELECT * FROM client_documents WHERE id = $1 AND client_id = $2",
    [documentId, clientId],
  );
  const row = result.rows[0];
  if (!row) throw errorResponse("Documento não encontrado.", 404);
  if (row.status === "ready") {
    res.json(serializeDocument(row));
    return;
  }

  try {
    const file = await objectStorageService.getObjectEntityFile(row.object_path);
    const [metadata] = await file.getMetadata();
    if (Number(metadata.size) !== Number(row.size_bytes) || metadata.contentType !== row.content_type) {
      throw errorResponse("O arquivo enviado não corresponde aos dados informados.", 422);
    }
    const updated = await pool.query(
      "UPDATE client_documents SET status = 'ready' WHERE id = $1 RETURNING *",
      [documentId],
    );
    res.json(serializeDocument(updated.rows[0]));
    return;
  } catch (error) {
    if ((error as { status?: number }).status === 422) throw error;
    req.log.warn({ errorName: error instanceof Error ? error.name : "Error" }, "Document upload is not yet available");
    res.status(503).json({ error: "Não foi possível confirmar o envio do arquivo." });
    return;
  }
});

router.get("/storage/client-documents/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw errorResponse("Identificador inválido.", 400);
  const result = await pool.query("SELECT * FROM client_documents WHERE id = $1 AND status = 'ready'", [id]);
  if (!result.rowCount) throw errorResponse("Documento não encontrado.", 404);
  return streamDocument(result.rows[0], req, res);
});

router.get("/storage/objects/*objectPath", async (req, res) => {
  const raw = req.params.objectPath;
  const path = Array.isArray(raw) ? raw.join("/") : raw;
  const objectPath = `/objects/${path}`;
  const result = await pool.query(
    "SELECT * FROM client_documents WHERE object_path = $1 AND status = 'ready'",
    [objectPath],
  );
  if (!result.rowCount) {
    res.status(404).json({ error: "Documento não encontrado." });
    return;
  }
  return streamDocument(result.rows[0], req, res);
});

export default router;
