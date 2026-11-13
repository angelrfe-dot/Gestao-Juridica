import {
  boolean,
  date,
  decimal,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const clientPersonTypeEnum = pgEnum("client_person_type", ["individual", "company"]);
export const clientStatusEnum = pgEnum("client_status", ["active", "inactive"]);
export const processStatusEnum = pgEnum("process_status", ["pre_registration", "analysis", "active", "suspended", "awaiting_decision", "sentence", "appeal", "agreement", "archived", "closed"]);
export const priorityEnum = pgEnum("priority", ["low", "normal", "high", "urgent"]);
export const taskStatusEnum = pgEnum("task_status", ["todo", "in_progress", "waiting", "done", "cancelled"]);
export const deadlineStatusEnum = pgEnum("deadline_status", ["pending", "in_progress", "done", "overdue", "cancelled"]);
export const appointmentKindEnum = pgEnum("appointment_kind", ["meeting", "hearing", "consultation", "return", "appointment", "task", "internal_event"]);
export const appointmentStatusEnum = pgEnum("appointment_status", ["scheduled", "completed", "cancelled"]);
export const interactionTypeEnum = pgEnum("client_interaction_type", ["service", "meeting", "conversation", "phone", "email", "other"]);
export const financialEntryTypeEnum = pgEnum("client_financial_entry_type", ["charge", "payment", "refund"]);
export const financialStatusEnum = pgEnum("client_financial_status", ["open", "paid", "cancelled"]);
export const clientDocumentTypeEnum = pgEnum("client_document_type", ["personal", "contract", "power_of_attorney", "other"]);
export const clientDocumentStatusEnum = pgEnum("client_document_status", ["pending", "ready"]);

export const officeRolesTable = pgTable("office_roles", {
  id: integer("id").primaryKey(),
  name: varchar("name", { length: 50 }).notNull().unique(),
});

export const officePermissionsTable = pgTable("office_permissions", {
  id: integer("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull().unique(),
});

export const officeRolePermissionsTable = pgTable("office_role_permissions", {
  roleId: integer("role_id").notNull().references(() => officeRolesTable.id, { onDelete: "cascade" }),
  permissionId: integer("permission_id").notNull().references(() => officePermissionsTable.id, { onDelete: "cascade" }),
});

export const officeMembersTable = pgTable("office_members", {
  id: integer("id").primaryKey(),
  name: varchar("name", { length: 180 }).notNull(),
  email: varchar("email", { length: 190 }).notNull().unique(),
  roleId: integer("role_id").references(() => officeRolesTable.id),
  active: boolean("active").notNull().default(true),
});

export const clientsTable = pgTable("clients", {
  id: serial("id").primaryKey(),
  personType: clientPersonTypeEnum("person_type").notNull(),
  name: varchar("name", { length: 180 }).notNull(),
  document: varchar("document", { length: 20 }).unique(),
  email: varchar("email", { length: 190 }),
  phone: varchar("phone", { length: 40 }),
  rg: varchar("rg", { length: 40 }),
  birthDate: date("birth_date"),
  maritalStatus: varchar("marital_status", { length: 40 }),
  profession: varchar("profession", { length: 100 }),
  whatsapp: varchar("whatsapp", { length: 40 }),
  zipCode: varchar("zip_code", { length: 12 }),
  address: varchar("address", { length: 180 }),
  addressNumber: varchar("address_number", { length: 20 }),
  complement: varchar("complement", { length: 100 }),
  district: varchar("district", { length: 100 }),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 2 }),
  notes: text("notes"),
  status: clientStatusEnum("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("clients_status_idx").on(table.status), index("clients_name_idx").on(table.name)]);

export const processesTable = pgTable("processes", {
  id: serial("id").primaryKey(),
  caseNumber: varchar("case_number", { length: 50 }).notNull().unique(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id),
  responsibleUserId: integer("responsible_user_id").references(() => officeMembersTable.id),
  area: varchar("area", { length: 100 }).notNull(),
  court: varchar("court", { length: 120 }),
  venue: varchar("venue", { length: 120 }),
  jurisdiction: varchar("jurisdiction", { length: 120 }),
  processType: varchar("process_type", { length: 100 }),
  className: varchar("class_name", { length: 120 }),
  subject: varchar("subject", { length: 180 }),
  opposingParty: varchar("opposing_party", { length: 180 }),
  opposingLawyer: varchar("opposing_lawyer", { length: 180 }),
  status: processStatusEnum("status").notNull().default("pre_registration"),
  priority: priorityEnum("priority").notNull().default("normal"),
  amount: decimal("amount", { precision: 14, scale: 2 }),
  distributionDate: date("distribution_date"),
  confidential: boolean("confidential").default(false),
  freeJustice: boolean("free_justice").default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("processes_client_id_idx").on(table.clientId), index("processes_status_idx").on(table.status)]);

export const tasksTable = pgTable("tasks", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 180 }).notNull(),
  description: text("description"),
  status: taskStatusEnum("status").notNull().default("todo"),
  priority: priorityEnum("priority").notNull().default("normal"),
  dueDate: date("due_date"),
  clientId: integer("client_id").references(() => clientsTable.id),
  processId: integer("process_id").references(() => processesTable.id),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("tasks_client_id_idx").on(table.clientId)]);

export const deadlinesTable = pgTable("deadlines", {
  id: serial("id").primaryKey(),
  description: varchar("description", { length: 180 }).notNull(),
  dueDate: date("due_date").notNull(),
  status: deadlineStatusEnum("status").notNull().default("pending"),
  priority: priorityEnum("priority").notNull().default("normal"),
  clientId: integer("client_id").references(() => clientsTable.id),
  processId: integer("process_id").references(() => processesTable.id),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("deadlines_client_id_idx").on(table.clientId), index("deadlines_due_date_idx").on(table.dueDate)]);

export const appointmentsTable = pgTable("appointments", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 180 }).notNull(),
  kind: appointmentKindEnum("kind").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: false }).notNull(),
  location: varchar("location", { length: 180 }),
  onlineUrl: varchar("online_url", { length: 500 }),
  status: appointmentStatusEnum("status").notNull().default("scheduled"),
  clientId: integer("client_id").references(() => clientsTable.id),
  processId: integer("process_id").references(() => processesTable.id),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("appointments_client_id_idx").on(table.clientId), index("appointments_starts_at_idx").on(table.startsAt)]);

export const clientRepresentativesTable = pgTable("client_representatives", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 180 }).notNull(),
  document: varchar("document", { length: 20 }),
  role: varchar("role", { length: 100 }),
  email: varchar("email", { length: 190 }),
  phone: varchar("phone", { length: 40 }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("client_representatives_client_id_idx").on(table.clientId)]);

export const clientInteractionsTable = pgTable("client_interactions", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id, { onDelete: "cascade" }),
  interactionType: interactionTypeEnum("interaction_type").notNull().default("service"),
  title: varchar("title", { length: 180 }).notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: false }).notNull(),
  summary: text("summary"),
  nextStep: varchar("next_step", { length: 255 }),
  createdBy: varchar("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("client_interactions_client_occurred_idx").on(table.clientId, table.occurredAt)]);

export const clientFinancialEntriesTable = pgTable("client_financial_entries", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id, { onDelete: "cascade" }),
  entryType: financialEntryTypeEnum("entry_type").notNull(),
  description: varchar("description", { length: 180 }).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  status: financialStatusEnum("status").notNull().default("open"),
  dueDate: date("due_date"),
  paidAt: date("paid_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("client_financial_entries_client_created_idx").on(table.clientId, table.createdAt)]);

export const clientInternalNotesTable = pgTable("client_internal_notes", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  createdBy: varchar("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("client_internal_notes_client_created_idx").on(table.clientId, table.createdAt)]);

export const clientDocumentsTable = pgTable("client_documents", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id, { onDelete: "cascade" }),
  documentType: clientDocumentTypeEnum("document_type").notNull(),
  title: varchar("title", { length: 180 }).notNull(),
  originalName: varchar("original_name", { length: 255 }).notNull(),
  contentType: varchar("content_type", { length: 120 }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  objectPath: varchar("object_path", { length: 500 }).notNull().unique(),
  notes: text("notes"),
  status: clientDocumentStatusEnum("status").notNull().default("pending"),
  uploadedBy: varchar("uploaded_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("client_documents_client_created_idx").on(table.clientId, table.createdAt)]);

export const auditLogsTable = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  actorUserId: varchar("actor_user_id").references(() => usersTable.id),
  legacyUserId: integer("legacy_user_id"),
  action: varchar("action", { length: 100 }).notNull(),
  entity: varchar("entity", { length: 100 }),
  entityId: integer("entity_id"),
  ipAddress: varchar("ip_address", { length: 64 }),
  createdAt: timestamp("created_at", { withTimezone: false }).notNull().defaultNow(),
}, (table) => [index("audit_logs_created_at_idx").on(table.createdAt)]);
