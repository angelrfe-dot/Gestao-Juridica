import { pool } from "@workspace/db";
import { Router, type Request } from "express";

const router = Router();
type Row = Record<string, any>;

const processStatuses = ["pre_registration", "analysis", "active", "suspended", "awaiting_decision", "sentence", "appeal", "agreement", "archived", "closed"];
const priorities = ["low", "normal", "high", "urgent"];
const taskStatuses = ["todo", "in_progress", "waiting", "done", "cancelled"];
const deadlineStatuses = ["pending", "in_progress", "done", "overdue", "cancelled"];
const appointmentKinds = ["meeting", "hearing", "consultation", "return", "appointment", "task", "internal_event"];
const appointmentStatuses = ["scheduled", "completed", "cancelled"];
const interactionTypes = ["service", "meeting", "conversation", "phone", "email", "other"];
const financialTypes = ["charge", "payment", "refund"];
const financialStatuses = ["open", "paid", "cancelled"];
const documentTypes = ["personal", "contract", "power_of_attorney", "other"];

const resourceFields: Record<string, string[]> = {
  clients: [
    "person_type", "name", "document", "email", "phone", "rg", "birth_date",
    "marital_status", "profession", "whatsapp", "zip_code", "address",
    "address_number", "complement", "district", "city", "state", "notes", "status",
  ],
  processes: [
    "case_number", "client_id", "responsible_user_id", "area", "court", "venue",
    "jurisdiction", "process_type", "class_name", "subject", "opposing_party",
    "opposing_lawyer", "status", "priority", "amount", "distribution_date",
    "confidential", "free_justice", "notes",
  ],
  tasks: ["title", "description", "status", "priority", "due_date", "client_id", "process_id"],
  deadlines: ["description", "due_date", "status", "priority", "client_id", "process_id"],
  appointments: ["title", "kind", "starts_at", "location", "online_url", "status", "client_id", "process_id"],
};

const sectionTables = {
  representatives: {
    table: "client_representatives",
    columns: ["name", "document", "role", "email", "phone", "notes"],
    order: "name ASC, id DESC",
  },
  interactions: {
    table: "client_interactions",
    columns: ["interaction_type", "title", "occurred_at", "summary", "next_step"],
    order: "occurred_at DESC, id DESC",
  },
  financial: {
    table: "client_financial_entries",
    columns: ["entry_type", "description", "amount", "status", "due_date", "paid_at", "notes"],
    order: "created_at DESC, id DESC",
  },
  notes: {
    table: "client_internal_notes",
    columns: ["content"],
    order: "created_at DESC, id DESC",
  },
  documents: {
    table: "client_documents",
    columns: ["title", "document_type", "notes"],
    order: "created_at DESC, id DESC",
  },
} as const;

function idParam(raw: string | string[]) {
  const id = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isSafeInteger(id) || id < 1) {
    const error = new Error("Identificador inválido.") as Error & { status: number };
    error.status = 400;
    throw error;
  }
  return id;
}

function bodyObject(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    const error = new Error("Envie um objeto JSON válido.") as Error & { status: number };
    error.status = 422;
    throw error;
  }
  return value as Row;
}

function fail(message: string, status: number): never {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  throw error;
}

async function query(sql: string, values: unknown[] = []) {
  return (await pool.query(sql, values)).rows as Row[];
}

async function first(sql: string, values: unknown[] = []) {
  return (await query(sql, values))[0] ?? null;
}

function selectAllowedFields(input: Row, allowlist: string[]) {
  return Object.fromEntries(Object.entries(input).filter(([key]) => allowlist.includes(key)));
}

function decimalAsNumber(row: Row) {
  if (row.amount !== null && row.amount !== undefined) row.amount = Number(row.amount);
  return row;
}

function documentDownloadUrl(id: number) {
  return `/api/storage/client-documents/${id}`;
}

function mapDocument(row: Row) {
  return {
    id: row.id,
    client_id: row.client_id,
    document_type: row.document_type,
    title: row.title,
    original_name: row.original_name,
    content_type: row.content_type,
    size_bytes: row.size_bytes,
    download_url: documentDownloadUrl(row.id),
    notes: row.notes,
    created_at: row.created_at,
  };
}

async function getClient(id: number) {
  const client = await first(
    `SELECT c.*, COALESCE(pc.processes_count, 0)::int AS processes_count
     FROM clients c
     LEFT JOIN (
       SELECT client_id, COUNT(*)::int AS processes_count
       FROM processes WHERE status <> 'archived' GROUP BY client_id
     ) pc ON pc.client_id = c.id
     WHERE c.id = $1`,
    [id],
  );
  if (!client) fail("Cliente não encontrado.", 404);
  const [processes, tasks, deadlines, representatives, interactions, financial, notes, documents] = await Promise.all([
    query(
      `SELECT p.*, c.name AS client_name,
        (SELECT COUNT(*)::int FROM deadlines d WHERE d.process_id = p.id) AS deadlines_count,
        (SELECT MIN(due_date) FROM deadlines d WHERE d.process_id = p.id AND d.status NOT IN ('done', 'cancelled')) AS next_deadline
       FROM processes p JOIN clients c ON c.id = p.client_id
       WHERE p.client_id = $1 ORDER BY p.created_at DESC, p.id DESC`,
      [id],
    ),
    query(
      `SELECT t.*, c.name AS client_name, p.case_number AS process_number
       FROM tasks t LEFT JOIN clients c ON c.id = t.client_id
       LEFT JOIN processes p ON p.id = t.process_id
       WHERE t.client_id = $1 ORDER BY t.created_at DESC, t.id DESC`,
      [id],
    ),
    query(
      `SELECT d.*, c.name AS client_name, p.case_number AS process_number
       FROM deadlines d LEFT JOIN clients c ON c.id = d.client_id
       LEFT JOIN processes p ON p.id = d.process_id
       WHERE d.client_id = $1 ORDER BY d.due_date, d.id`,
      [id],
    ),
    query(`SELECT * FROM client_representatives WHERE client_id = $1 ORDER BY name, id DESC`, [id]),
    query(`SELECT * FROM client_interactions WHERE client_id = $1 ORDER BY occurred_at DESC, id DESC`, [id]),
    query(`SELECT * FROM client_financial_entries WHERE client_id = $1 ORDER BY created_at DESC, id DESC`, [id]),
    query(`SELECT * FROM client_internal_notes WHERE client_id = $1 ORDER BY created_at DESC, id DESC`, [id]),
    query(`SELECT * FROM client_documents WHERE client_id = $1 AND status = 'ready' ORDER BY created_at DESC, id DESC`, [id]),
  ]);
  return {
    ...client,
    processes: processes.map(decimalAsNumber),
    tasks,
    deadlines,
    representatives,
    interactions,
    financial: financial.map(decimalAsNumber),
    notes_history: notes,
    documents: documents.map(mapDocument),
  };
}

async function getProcess(id: number) {
  const process = await first(
    `SELECT p.*, c.name AS client_name, m.name AS responsible_name,
      (SELECT COUNT(*)::int FROM deadlines d WHERE d.process_id = p.id) AS deadlines_count,
      (SELECT MIN(due_date) FROM deadlines d WHERE d.process_id = p.id AND d.status NOT IN ('done', 'cancelled')) AS next_deadline
     FROM processes p JOIN clients c ON c.id = p.client_id
     LEFT JOIN office_members m ON m.id = p.responsible_user_id
     WHERE p.id = $1`,
    [id],
  );
  if (!process) fail("Processo não encontrado.", 404);
  const [deadlines, tasks, appointments] = await Promise.all([
    query(
      `SELECT d.*, c.name AS client_name, p.case_number AS process_number
       FROM deadlines d LEFT JOIN clients c ON c.id = d.client_id
       LEFT JOIN processes p ON p.id = d.process_id WHERE d.process_id = $1 ORDER BY d.due_date`,
      [id],
    ),
    query(
      `SELECT t.*, c.name AS client_name, p.case_number AS process_number
       FROM tasks t LEFT JOIN clients c ON c.id = t.client_id
       LEFT JOIN processes p ON p.id = t.process_id WHERE t.process_id = $1 ORDER BY t.created_at DESC`,
      [id],
    ),
    query(
      `SELECT a.*, c.name AS client_name, p.case_number AS process_number
       FROM appointments a LEFT JOIN clients c ON c.id = a.client_id
       LEFT JOIN processes p ON p.id = a.process_id WHERE a.process_id = $1 ORDER BY a.starts_at DESC`,
      [id],
    ),
  ]);
  return { ...decimalAsNumber(process), deadlines, tasks, appointments };
}

function normalizeBrazilianDocument(value: string, personType: string) {
  const trimmed = value.trim().toUpperCase();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (personType === "individual") {
    if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return null;
    const digit = (part: string, weight: number) => {
      let sum = 0;
      for (let i = 0; i < part.length; i++) sum += Number(part[i]) * (weight - i);
      const rest = sum % 11;
      return rest < 2 ? 0 : 11 - rest;
    };
    const firstDigit = digit(digits.slice(0, 9), 10);
    const secondDigit = digit(`${digits.slice(0, 9)}${firstDigit}`, 11);
    return Number(digits[9]) === firstDigit && Number(digits[10]) === secondDigit ? trimmed : null;
  }
  if (personType !== "company") return null;
  const cnpj = trimmed.replace(/[./\-\s]/g, "");
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^([A-Z0-9])\1{13}$/.test(cnpj)) return null;
  const calculate = (characters: string, weights: number[]) => {
    const sum = [...characters].reduce((total, char, index) => total + (char.charCodeAt(0) - 48) * weights[index], 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const firstDigit = calculate(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const secondDigit = calculate(`${cnpj.slice(0, 12)}${firstDigit}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return Number(cnpj[12]) === firstDigit && Number(cnpj[13]) === secondDigit ? trimmed : null;
}

function isValidBrazilianPhone(value: string) {
  if (!/^\+?[\d\s().-]+$/.test(value.trim())) return false;
  let digits = value.replace(/\D/g, "");
  if ((value.trim().startsWith("+") || digits.length > 11) && digits.startsWith("55")) digits = digits.slice(2);
  return /^[1-9]\d(?:[2-9]\d{7}|9\d{8})$/.test(digits);
}

async function normalizeClientFields(input: Row, id?: number) {
  const data = selectAllowedFields(input, resourceFields.clients);
  const existing = id ? await first("SELECT person_type, document, email, phone FROM clients WHERE id = $1", [id]) : null;
  if (id && !existing) fail("Cliente não encontrado.", 404);
  if (!id && (!data.person_type || !data.name?.trim())) fail("Informe o tipo e o nome do cliente.", 422);
  if (data.person_type && !["individual", "company"].includes(data.person_type)) fail("Tipo de pessoa inválido.", 422);
  const personType = data.person_type ?? existing?.person_type;

  if (Object.hasOwn(data, "document")) {
    const value = String(data.document ?? "").trim();
    if (!value) data.document = null;
    else if (existing && value === existing.document && personType === existing.person_type) data.document = existing.document;
    else {
      const normalized = normalizeBrazilianDocument(value, personType);
      if (!normalized) fail(personType === "individual" ? "CPF inválido." : "CNPJ inválido.", 422);
      data.document = normalized;
    }
  } else if (existing && personType !== existing.person_type && existing.document) {
    if (!normalizeBrazilianDocument(existing.document, personType)) {
      fail(personType === "individual" ? "CPF inválido." : "CNPJ inválido.", 422);
    }
  }

  if (Object.hasOwn(data, "email")) {
    const value = String(data.email ?? "").trim();
    if (!value) data.email = null;
    else if (existing && value === existing.email) data.email = existing.email;
    else if (value.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) fail("E-mail inválido.", 422);
    else data.email = value.toLowerCase();
  }
  if (Object.hasOwn(data, "phone")) {
    const value = String(data.phone ?? "").trim();
    if (!value) data.phone = null;
    else if (existing && value === existing.phone) data.phone = existing.phone;
    else if (!isValidBrazilianPhone(value)) fail("Telefone inválido.", 422);
    else data.phone = value;
  }
  if (Object.hasOwn(data, "name")) {
    data.name = String(data.name ?? "").trim();
    if (data.name.length < 2 || data.name.length > 180) fail("Informe um nome válido.", 422);
  }
  return data;
}

function validateResource(resource: string, data: Row, method: string) {
  const required: Record<string, string[]> = {
    clients: method === "POST" ? ["person_type", "name"] : [],
    processes: method === "POST" ? ["case_number", "client_id", "area"] : [],
    tasks: method === "POST" ? ["title"] : [],
    deadlines: method === "POST" ? ["description", "due_date"] : [],
    appointments: method === "POST" ? ["title", "kind", "starts_at"] : [],
  };
  for (const key of required[resource] ?? []) {
    if (data[key] === undefined || data[key] === null || data[key] === "") fail(`Campo obrigatório: ${key}.`, 422);
  }
  const enums: Record<string, Record<string, string[]>> = {
    clients: { person_type: ["individual", "company"], status: ["active", "inactive"] },
    processes: { status: processStatuses, priority: priorities },
    tasks: { status: taskStatuses, priority: priorities },
    deadlines: { status: deadlineStatuses, priority: priorities },
    appointments: { kind: appointmentKinds, status: appointmentStatuses },
  };
  for (const [key, values] of Object.entries(enums[resource] ?? {})) {
    if (data[key] !== undefined && data[key] !== null && !values.includes(data[key])) fail(`Valor inválido: ${key}.`, 422);
  }
  for (const key of ["client_id", "process_id", "responsible_user_id"]) {
    if (data[key] !== undefined && data[key] !== null) {
      const value = Number(data[key]);
      if (!Number.isSafeInteger(value) || value < 1) fail(`Valor inválido: ${key}.`, 422);
      data[key] = value;
    }
  }
}

async function writeAudit(req: Request, action: string, entity: string, entityId: number) {
  await pool.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity, entity_id, ip_address)
     VALUES ($1, $2, $3, $4, $5)`,
    [req.user?.id ?? null, action, entity, entityId, req.ip ?? null],
  );
}

router.get("/dashboard/summary", async (_req, res) => {
  const [clients, processes, deadlines, tasks, appointments, upcomingDeadlines, upcomingAppointments, recentActivity] = await Promise.all([
    first(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'active')::int AS active FROM clients`),
    first(`SELECT COUNT(*) FILTER (WHERE status <> 'archived')::int AS total,
      COUNT(*) FILTER (WHERE status IN ('active', 'analysis', 'awaiting_decision'))::int AS active FROM processes`),
    first(`SELECT COUNT(*) FILTER (WHERE status IN ('pending', 'in_progress'))::int AS open,
      COUNT(*) FILTER (WHERE status = 'overdue' OR (due_date < CURRENT_DATE AND status IN ('pending', 'in_progress')))::int AS overdue FROM deadlines`),
    first(`SELECT COUNT(*) FILTER (WHERE status NOT IN ('done', 'cancelled'))::int AS open FROM tasks`),
    first(`SELECT COUNT(*)::int AS total FROM appointments WHERE DATE(starts_at) = CURRENT_DATE AND status = 'scheduled'`),
    query(
      `SELECT d.*, c.name AS client_name, p.case_number AS process_number
       FROM deadlines d LEFT JOIN clients c ON c.id = d.client_id
       LEFT JOIN processes p ON p.id = d.process_id
       WHERE d.due_date >= CURRENT_DATE AND d.status NOT IN ('done', 'cancelled')
       ORDER BY d.due_date LIMIT 5`,
    ),
    query(
      `SELECT a.*, c.name AS client_name, p.case_number AS process_number
       FROM appointments a LEFT JOIN clients c ON c.id = a.client_id
       LEFT JOIN processes p ON p.id = a.process_id
       WHERE a.starts_at >= NOW() ORDER BY a.starts_at LIMIT 5`,
    ),
    query(
      `SELECT i.title AS label, COALESCE(i.summary, '') AS description,
        i.occurred_at AS created_at, 'client' AS category
       FROM client_interactions i ORDER BY i.occurred_at DESC LIMIT 5`,
    ),
  ]);
  res.json({
    clients_total: clients.total,
    clients_active: clients.active,
    processes_total: processes.total,
    processes_active: processes.active,
    deadlines_open: deadlines.open,
    deadlines_overdue: deadlines.overdue,
    tasks_open: tasks.open,
    appointments_today: appointments.total,
    upcoming_deadlines: upcomingDeadlines,
    upcoming_appointments: upcomingAppointments,
    recent_activity: recentActivity,
  });
});

router.get("/clients", async (req, res) => {
  const values: unknown[] = [];
  const filters: string[] = [];
  if (req.query.status) {
    if (!["active", "inactive"].includes(String(req.query.status))) fail("Status inválido.", 400);
    values.push(req.query.status);
    filters.push(`c.status = $${values.length}`);
  }
  if (req.query.q) {
    values.push(`%${String(req.query.q).trim()}%`);
    filters.push(`(c.name ILIKE $${values.length} OR c.document ILIKE $${values.length} OR c.email ILIKE $${values.length})`);
  }
  const clients = await query(
    `SELECT c.*, COALESCE(pc.processes_count, 0)::int AS processes_count
     FROM clients c
     LEFT JOIN (
       SELECT client_id, COUNT(*)::int AS processes_count FROM processes
       WHERE status <> 'archived' GROUP BY client_id
     ) pc ON pc.client_id = c.id
     ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
     ORDER BY c.created_at DESC, c.id DESC`,
    values,
  );
  res.json(clients);
});

router.get("/clients/:id", async (req, res) => res.json(await getClient(idParam(req.params.id))));

router.post("/clients", async (req, res) => {
  const input = bodyObject(req.body);
  const data = await normalizeClientFields(input);
  validateResource("clients", data, "POST");
  const columns = Object.keys(data);
  const result = await pool.query(
    `INSERT INTO clients (${columns.join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")}) RETURNING id`,
    columns.map((column) => data[column]),
  );
  const id = Number(result.rows[0].id);
  await writeAudit(req, "create", "clients", id);
  res.status(201).json(await getClient(id));
});

router.patch("/clients/:id", async (req, res) => {
  const id = idParam(req.params.id);
  const data = await normalizeClientFields(bodyObject(req.body), id);
  if (!Object.keys(data).length) fail("Nenhuma alteração informada.", 422);
  const columns = Object.keys(data);
  await pool.query(
    `UPDATE clients SET ${columns.map((column, index) => `${column} = $${index + 1}`).join(", ")}, updated_at = NOW() WHERE id = $${columns.length + 1}`,
    [...columns.map((column) => data[column]), id],
  );
  await writeAudit(req, "update", "clients", id);
  res.json(await getClient(id));
});

router.delete("/clients/:id", async (req, res) => {
  const id = idParam(req.params.id);
  const result = await pool.query("UPDATE clients SET status = 'inactive', updated_at = NOW() WHERE id = $1 RETURNING id", [id]);
  if (!result.rowCount) fail("Cliente não encontrado.", 404);
  await writeAudit(req, "deactivate", "clients", id);
  res.json({ message: "Cliente desativado." });
});

router.get("/processes", async (req, res) => {
  const values: unknown[] = [];
  const filters: string[] = [];
  if (req.query.status) {
    if (!processStatuses.includes(String(req.query.status))) fail("Status inválido.", 400);
    values.push(req.query.status);
    filters.push(`p.status = $${values.length}`);
  }
  if (req.query.q) {
    values.push(`%${String(req.query.q).trim()}%`);
    filters.push(`(p.case_number ILIKE $${values.length} OR p.area ILIKE $${values.length} OR c.name ILIKE $${values.length} OR p.subject ILIKE $${values.length})`);
  }
  const processes = await query(
    `SELECT p.*, c.name AS client_name,
      (SELECT COUNT(*)::int FROM deadlines d WHERE d.process_id = p.id) AS deadlines_count,
      (SELECT MIN(due_date) FROM deadlines d WHERE d.process_id = p.id AND d.status NOT IN ('done', 'cancelled')) AS next_deadline
     FROM processes p JOIN clients c ON c.id = p.client_id
     ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
     ORDER BY p.created_at DESC, p.id DESC`,
    values,
  );
  res.json(processes.map(decimalAsNumber));
});

router.get("/processes/:id", async (req, res) => res.json(await getProcess(idParam(req.params.id))));

async function listResource(req: Request, res: import("express").Response, resource: "tasks" | "deadlines" | "appointments") {
  const table = resource;
  const allowedStatus = resource === "tasks" ? taskStatuses : resource === "deadlines" ? deadlineStatuses : appointmentStatuses;
  const values: unknown[] = [];
  const filters: string[] = [];
  if (req.query.status) {
    if (!allowedStatus.includes(String(req.query.status))) fail("Status inválido.", 400);
    values.push(req.query.status);
    filters.push(`x.status = $${values.length}`);
  }
  if (req.query.q) {
    values.push(`%${String(req.query.q).trim()}%`);
    const number = `$${values.length}`;
    const search = resource === "tasks"
      ? `(x.title ILIKE ${number} OR x.description ILIKE ${number} OR c.name ILIKE ${number} OR p.case_number ILIKE ${number})`
      : resource === "deadlines"
        ? `(x.description ILIKE ${number} OR c.name ILIKE ${number} OR p.case_number ILIKE ${number})`
        : `(x.title ILIKE ${number} OR c.name ILIKE ${number} OR p.case_number ILIKE ${number})`;
    filters.push(search);
  }
  res.json(await query(
    `SELECT x.*, c.name AS client_name, p.case_number AS process_number
     FROM ${table} x LEFT JOIN clients c ON c.id = x.client_id
     LEFT JOIN processes p ON p.id = x.process_id
     ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
     ORDER BY x.created_at DESC, x.id DESC`,
    values,
  ));
}

router.get("/tasks", (req, res) => listResource(req, res, "tasks"));
router.get("/deadlines", (req, res) => listResource(req, res, "deadlines"));
router.get("/appointments", (req, res) => listResource(req, res, "appointments"));

const resourceConfig = {
  processes: { fields: resourceFields.processes, table: "processes", get: getProcess, softDelete: true },
  tasks: { fields: resourceFields.tasks, table: "tasks", get: null, softDelete: false },
  deadlines: { fields: resourceFields.deadlines, table: "deadlines", get: null, softDelete: false },
  appointments: { fields: resourceFields.appointments, table: "appointments", get: null, softDelete: false },
} as const;

async function writeResource(resource: keyof typeof resourceConfig, req: Request, res: import("express").Response, create: boolean) {
  const input = bodyObject(req.body);
  const config = resourceConfig[resource];
  const data = selectAllowedFields(input, [...config.fields]);
  validateResource(resource, data, create ? "POST" : "PATCH");
  const id = create ? null : idParam(req.params.id);
  if (!create && !await first(`SELECT id FROM ${config.table} WHERE id = $1`, [id])) fail("Registro não encontrado.", 404);
  if (!create && !Object.keys(data).length) fail("Nenhuma alteração informada.", 422);
  let recordId: number;
  if (create) {
    const columns = Object.keys(data);
    const result = await pool.query(
      `INSERT INTO ${config.table} (${columns.join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")}) RETURNING id`,
      columns.map((column) => data[column]),
    );
    recordId = Number(result.rows[0].id);
  } else {
    const columns = Object.keys(data);
    await pool.query(
      `UPDATE ${config.table} SET ${columns.map((column, index) => `${column} = $${index + 1}`).join(", ")} WHERE id = $${columns.length + 1}`,
      [...columns.map((column) => data[column]), id],
    );
    recordId = id!;
  }
  await writeAudit(req, create ? "create" : "update", resource, recordId);
  if (resource === "processes") {
    const detail = await getProcess(recordId);
    res.status(create ? 201 : 200).json(detail);
    return;
  }
  const row = await first(
    `SELECT x.*, c.name AS client_name, p.case_number AS process_number
     FROM ${config.table} x LEFT JOIN clients c ON c.id = x.client_id
     LEFT JOIN processes p ON p.id = x.process_id WHERE x.id = $1`,
    [recordId],
  );
  res.status(create ? 201 : 200).json(row);
}

router.post("/processes", (req, res) => writeResource("processes", req, res, true));
router.patch("/processes/:id", (req, res) => writeResource("processes", req, res, false));
for (const resource of ["tasks", "deadlines", "appointments"] as const) {
  router.post(`/${resource}`, (req, res) => writeResource(resource, req, res, true));
  router.patch(`/${resource}/:id`, (req, res) => writeResource(resource, req, res, false));
  router.delete(`/${resource}/:id`, async (req, res) => {
    const id = idParam(req.params.id);
    const result = await pool.query(`DELETE FROM ${resource} WHERE id = $1 RETURNING id`, [id]);
    if (!result.rowCount) fail("Registro não encontrado.", 404);
    await writeAudit(req, "delete", resource, id);
    res.json({ message: "Registro removido." });
  });
}
router.delete("/processes/:id", async (req, res) => {
  const id = idParam(req.params.id);
  const result = await pool.query("UPDATE processes SET status = 'archived', updated_at = NOW() WHERE id = $1 RETURNING id", [id]);
  if (!result.rowCount) fail("Processo não encontrado.", 404);
  await writeAudit(req, "archive", "processes", id);
  res.json({ message: "Processo arquivado." });
});

router.get("/clients/:id/:section", async (req, res) => {
  const id = idParam(req.params.id);
  const section = req.params.section as keyof typeof sectionTables;
  const config = sectionTables[section];
  if (!config) {
    res.status(404).json({ error: "Seção não encontrada." });
    return;
  }
  if (!await first("SELECT id FROM clients WHERE id = $1", [id])) fail("Cliente não encontrado.", 404);
  const filter = section === "documents" ? " AND status = 'ready'" : "";
  const rows = await query(`SELECT * FROM ${config.table} WHERE client_id = $1${filter} ORDER BY ${config.order}`, [id]);
  res.json(section === "documents" ? rows.map(mapDocument) : section === "financial" ? rows.map(decimalAsNumber) : rows);
  return;
});

router.post("/clients/:id/:section", async (req, res) => {
  const id = idParam(req.params.id);
  const section = req.params.section as keyof typeof sectionTables;
  const config = sectionTables[section];
  if (!config || section === "documents") {
    res.status(404).json({ error: "Seção não encontrada." });
    return;
  }
  if (!await first("SELECT id FROM clients WHERE id = $1", [id])) fail("Cliente não encontrado.", 404);
  const input = bodyObject(req.body);
  const data = selectAllowedFields(input, [...config.columns]);
  if (section === "representatives") {
    if (!String(data.name ?? "").trim()) fail("Informe o nome do representante.", 422);
    data.name = String(data.name).trim();
    if (data.document && !normalizeBrazilianDocument(String(data.document), "individual")) fail("CPF do representante inválido.", 422);
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email))) fail("E-mail do representante inválido.", 422);
  } else if (section === "interactions") {
    if (!interactionTypes.includes(String(data.interaction_type))) fail("Tipo de atendimento inválido.", 422);
    if (!String(data.title ?? "").trim() || !data.occurred_at) fail("Informe o título e a data do registro.", 422);
  } else if (section === "financial") {
    if (!financialTypes.includes(String(data.entry_type)) || !String(data.description ?? "").trim()) fail("Informe o tipo e a descrição do lançamento.", 422);
    if (!Number.isFinite(Number(data.amount)) || Number(data.amount) <= 0) fail("Informe um valor maior que zero.", 422);
    if (data.status && !financialStatuses.includes(String(data.status))) fail("Status financeiro inválido.", 422);
  } else if (!String(data.content ?? "").trim()) {
    fail("Escreva a observação interna.", 422);
  }
  const columns = ["client_id", ...Object.keys(data)];
  const values: unknown[] = [id, ...Object.values(data)];
  if (section === "interactions" || section === "notes") {
    columns.push("created_by");
    values.push(req.user?.id ?? null);
  }
  const result = await pool.query(
    `INSERT INTO ${config.table} (${columns.join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")}) RETURNING *`,
    values,
  );
  const record = result.rows[0] as Row;
  await writeAudit(req, "create", config.table, Number(record.id));
  res.status(201).json(section === "financial" ? decimalAsNumber(record) : record);
  return;
});

const recordTypes = {
  representatives: { table: "client_representatives", columns: sectionTables.representatives.columns, updateTimestamp: true },
  interactions: { table: "client_interactions", columns: sectionTables.interactions.columns, updateTimestamp: false },
  financial: { table: "client_financial_entries", columns: sectionTables.financial.columns, updateTimestamp: false },
  notes: { table: "client_internal_notes", columns: sectionTables.notes.columns, updateTimestamp: true },
  documents: { table: "client_documents", columns: ["title", "document_type", "notes"], updateTimestamp: false },
} as const;

router.patch("/client-records/:recordType/:id", async (req, res) => {
  const id = idParam(req.params.id);
  const kind = req.params.recordType as keyof typeof recordTypes;
  const config = recordTypes[kind];
  if (!config) {
    res.status(404).json({ error: "Registro não encontrado." });
    return;
  }
  const input = bodyObject(req.body);
  const data = selectAllowedFields(input, [...config.columns]);
  if (!Object.keys(data).length) fail("Nenhuma alteração informada.", 422);
  if (kind === "documents" && data.document_type && !documentTypes.includes(String(data.document_type))) fail("Tipo de documento inválido.", 422);
  if (kind === "financial") {
    if (data.amount !== undefined && (!Number.isFinite(Number(data.amount)) || Number(data.amount) <= 0)) fail("Informe um valor maior que zero.", 422);
    if (data.entry_type && !financialTypes.includes(String(data.entry_type))) fail("Tipo financeiro inválido.", 422);
    if (data.status && !financialStatuses.includes(String(data.status))) fail("Status financeiro inválido.", 422);
  }
  if (kind === "interactions" && data.interaction_type && !interactionTypes.includes(String(data.interaction_type))) fail("Tipo de atendimento inválido.", 422);
  if (kind === "representatives" && data.document && !normalizeBrazilianDocument(String(data.document), "individual")) fail("CPF do representante inválido.", 422);
  const existing = await first(`SELECT * FROM ${config.table} WHERE id = $1`, [id]);
  if (!existing) fail("Registro não encontrado.", 404);
  const columns = Object.keys(data);
  await pool.query(
    `UPDATE ${config.table} SET ${columns.map((column, index) => `${column} = $${index + 1}`).join(", ")}${config.updateTimestamp ? ", updated_at = NOW()" : ""} WHERE id = $${columns.length + 1}`,
    [...columns.map((column) => data[column]), id],
  );
  await writeAudit(req, "update", config.table, id);
  const updated = await first(`SELECT * FROM ${config.table} WHERE id = $1`, [id]);
  res.json(kind === "documents" ? mapDocument(updated) : kind === "financial" ? decimalAsNumber(updated) : updated);
  return;
});

router.delete("/client-records/:recordType/:id", async (req, res) => {
  const id = idParam(req.params.id);
  const kind = req.params.recordType as keyof typeof recordTypes;
  const config = recordTypes[kind];
  if (!config) {
    res.status(404).json({ error: "Registro não encontrado." });
    return;
  }
  const existing = await first(`SELECT * FROM ${config.table} WHERE id = $1`, [id]);
  if (!existing) fail("Registro não encontrado.", 404);
  if (kind === "documents" && existing.status === "ready") {
    const { objectStorageService } = await import("../lib/objectStorage");
    const file = await objectStorageService.getObjectEntityFile(existing.object_path);
    await file.delete();
  }
  await pool.query(`DELETE FROM ${config.table} WHERE id = $1`, [id]);
  await writeAudit(req, "delete", config.table, id);
  res.json({ message: "Registro removido." });
  return;
});

export default router;
