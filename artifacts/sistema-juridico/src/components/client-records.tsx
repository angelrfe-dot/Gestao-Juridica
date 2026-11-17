import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createClientFinancialEntry,
  createClientInteraction,
  createClientInternalNote,
  createClientRepresentative,
  completeClientDocumentUpload,
  deleteClientRecord,
  getGetClientQueryKey,
  requestUploadUrl,
} from "@workspace/api-client-react";
import type {
  ClientDetail,
  ClientDocument,
  ClientFinancialEntry,
  ClientInteraction,
  ClientInternalNote,
  ClientRepresentative,
  ClientFinancialEntryInput,
  ClientInteractionInput,
  ClientInternalNoteInput,
  ClientRepresentativeInput,
  ClientRecordInput,
} from "@workspace/api-client-react";
import {
  CalendarDays,
  FileText,
  HandCoins,
  MessageSquareText,
  Plus,
  StickyNote,
  Trash2,
  Upload,
  UsersRound,
} from "lucide-react";
import {
  formatBrazilianDocument,
  formatBrazilianPhone,
  isValidBrazilianDocument,
  isValidBrazilianEmail,
} from "@/lib/br-form-validation";

type SectionKey = "representatives" | "interactions" | "documents" | "financial" | "notes";
type Props = { client: ClientDetail; onChanged: () => void };

const sections: { id: SectionKey; label: string; icon: typeof UsersRound }[] = [
  { id: "representatives", label: "Representantes", icon: UsersRound },
  { id: "interactions", label: "Atendimentos", icon: MessageSquareText },
  { id: "documents", label: "Documentos", icon: FileText },
  { id: "financial", label: "Financeiro", icon: HandCoins },
  { id: "notes", label: "Observações", icon: StickyNote },
];

function messageFromError(error: unknown) {
  const value = error as { data?: { error?: string }; message?: string };
  return value?.data?.error || value?.message || "Não foi possível salvar. Tente novamente.";
}

function localDateTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function dateLabel(value?: string | null, withTime = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("pt-BR", withTime
    ? { dateStyle: "medium", timeStyle: "short" }
    : { dateStyle: "medium" });
}

function money(value: number) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function categoryLabel(value: string) {
  const labels: Record<string, string> = {
    personal: "Documento pessoal",
    contract: "Contrato",
    power_of_attorney: "Procuração",
    other: "Outro documento",
    service: "Atendimento",
    meeting: "Reunião",
    conversation: "Conversa",
    phone: "Ligação",
    email: "E-mail",
    other_interaction: "Outro contato",
    charge: "Cobrança",
    payment: "Pagamento",
    refund: "Estorno",
    open: "Em aberto",
    paid: "Pago",
    cancelled: "Cancelado",
  };
  return labels[value] ?? value;
}

function RecordSection({ children }: { children: React.ReactNode }) {
  return <section className="client-record-panel panel">{children}</section>;
}

function RecordHeader({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) {
  return <div className="client-record-header"><div><h3>{title}</h3><p>{detail}</p></div>{action}</div>;
}

function DeleteButton({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" className="icon-button danger-icon" aria-label={label} title={label} onClick={onClick}><Trash2 size={15} /></button>;
}

function Representatives({ client, items, onChanged }: { client: ClientDetail; items: ClientRepresentative[]; onChanged: () => void }) {
  const [form, setForm] = useState<ClientRepresentativeInput>({ name: "", document: "", role: "", email: "", phone: "", notes: "" });
  const [error, setError] = useState("");
  const create = useMutation({ mutationFn: (payload: ClientRepresentativeInput) => createClientRepresentative(client.id, payload), onSuccess: () => { onChanged(); setForm({ name: "", document: "", role: "", email: "", phone: "", notes: "" }); } });
  const remove = useMutation({ mutationFn: (id: number) => deleteClientRecord("representatives", id), onSuccess: onChanged });
  const set = (key: keyof ClientRepresentativeInput, value: string | null) => setForm((current) => ({ ...current, [key]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const cpf = form.document?.trim() ?? "";
    if (cpf && !isValidBrazilianDocument(cpf, "individual")) return setError("Informe um CPF válido para o representante.");
    if (form.email && !isValidBrazilianEmail(form.email)) return setError("Informe um e-mail válido.");
    create.mutate({ ...form, name: form.name.trim(), document: cpf || null, email: form.email?.trim().toLowerCase() || null, phone: form.phone?.trim() || null }, { onError: (reason) => setError(messageFromError(reason)) });
  };
  return <RecordSection>
    <RecordHeader title="Representantes legais" detail="Pessoas autorizadas a representar este cliente." />
    <form className="client-record-form" onSubmit={submit}>
      <div className="record-form-grid">
        <label className="field"><span>Nome</span><input className="form-control sj-input" value={form.name} onChange={(event) => set("name", event.target.value)} required maxLength={180} placeholder="Nome do representante" /></label>
        <label className="field"><span>CPF</span><input className="form-control sj-input" value={form.document ?? ""} onChange={(event) => set("document", formatBrazilianDocument(event.target.value, "individual"))} inputMode="numeric" maxLength={14} placeholder="000.000.000-00" /></label>
        <label className="field"><span>Função / vínculo</span><input className="form-control sj-input" value={form.role ?? ""} onChange={(event) => set("role", event.target.value)} maxLength={100} placeholder="Sócio, responsável legal..." /></label>
        <label className="field"><span>E-mail</span><input className="form-control sj-input" type="email" value={form.email ?? ""} onChange={(event) => set("email", event.target.value)} maxLength={190} placeholder="representante@email.com" /></label>
        <label className="field"><span>Telefone</span><input className="form-control sj-input" value={form.phone ?? ""} onChange={(event) => set("phone", formatBrazilianPhone(event.target.value))} inputMode="tel" maxLength={20} placeholder="(11) 98765-4321" /></label>
      </div>
      {error && <p className="record-error" role="alert">{error}</p>}
      <button className="btn btn-primary btn-sm" disabled={create.isPending}><Plus size={15} />{create.isPending ? "Salvando…" : "Adicionar representante"}</button>
    </form>
    <div className="record-list">
      {items.length ? items.map((item) => <article className="record-row" key={item.id}>
        <div className="record-avatar">{item.name.slice(0, 1).toUpperCase()}</div>
        <div className="record-row-main"><strong>{item.name}</strong><span>{[item.role, item.document, item.email, item.phone].filter(Boolean).join(" · ") || "Sem dados adicionais"}</span>{item.notes && <small>{item.notes}</small>}</div>
        <DeleteButton label="Excluir representante" onClick={() => window.confirm(`Excluir ${item.name}?`) && remove.mutate(item.id)} />
      </article>) : <div className="record-empty">Nenhum representante cadastrado.</div>}
    </div>
  </RecordSection>;
}

function Interactions({ client, items, onChanged }: { client: ClientDetail; items: ClientInteraction[]; onChanged: () => void }) {
  const [form, setForm] = useState<ClientInteractionInput>({ interaction_type: "service", title: "", occurred_at: localDateTime(new Date().toISOString()), summary: "", next_step: "" });
  const [error, setError] = useState("");
  const create = useMutation({ mutationFn: (payload: ClientInteractionInput) => createClientInteraction(client.id, payload), onSuccess: () => { onChanged(); setForm((current) => ({ ...current, title: "", summary: "", next_step: "" })); } });
  const remove = useMutation({ mutationFn: (id: number) => deleteClientRecord("interactions", id), onSuccess: onChanged });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    create.mutate({ ...form, title: form.title.trim(), occurred_at: new Date(form.occurred_at).toISOString(), summary: form.summary?.trim() || null, next_step: form.next_step?.trim() || null }, { onError: (reason) => setError(messageFromError(reason)) });
  };
  return <RecordSection>
    <RecordHeader title="Histórico de atendimentos" detail="Reuniões, conversas, ligações e próximos passos." />
    <form className="client-record-form" onSubmit={submit}>
      <div className="record-form-grid">
        <label className="field"><span>Tipo de contato</span><select className="form-select sj-input" value={form.interaction_type} onChange={(event) => setForm({ ...form, interaction_type: event.target.value as ClientInteractionInput["interaction_type"] })}>{["service", "meeting", "conversation", "phone", "email", "other"].map((type) => <option key={type} value={type}>{categoryLabel(type === "other" ? "other_interaction" : type)}</option>)}</select></label>
        <label className="field"><span>Título</span><input className="form-control sj-input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required maxLength={180} placeholder="Ex.: Reunião de alinhamento" /></label>
        <label className="field"><span>Data e hora</span><input className="form-control sj-input" type="datetime-local" value={form.occurred_at} onChange={(event) => setForm({ ...form, occurred_at: event.target.value })} required /></label>
        <label className="field"><span>Próximo passo</span><input className="form-control sj-input" value={form.next_step ?? ""} onChange={(event) => setForm({ ...form, next_step: event.target.value })} maxLength={255} placeholder="Ex.: Enviar documentos" /></label>
      </div>
      <label className="field"><span>Resumo</span><textarea className="form-control sj-input" rows={3} value={form.summary ?? ""} onChange={(event) => setForm({ ...form, summary: event.target.value })} maxLength={4000} placeholder="Registre os pontos importantes da conversa." /></label>
      {error && <p className="record-error" role="alert">{error}</p>}
      <button className="btn btn-primary btn-sm" disabled={create.isPending}><Plus size={15} />{create.isPending ? "Salvando…" : "Registrar contato"}</button>
    </form>
    <div className="record-list">
      {items.length ? items.map((item) => <article className="record-row record-timeline" key={item.id}>
        <div className="timeline-mark"><CalendarDays size={16} /></div>
        <div className="record-row-main"><div className="record-title-line"><strong>{item.title}</strong><span className="record-pill">{categoryLabel(item.interaction_type)}</span></div><time>{dateLabel(item.occurred_at, true)}</time>{item.summary && <p>{item.summary}</p>}{item.next_step && <small><b>Próximo passo:</b> {item.next_step}</small>}</div>
        <DeleteButton label="Excluir registro" onClick={() => window.confirm("Excluir este registro do histórico?") && remove.mutate(item.id)} />
      </article>) : <div className="record-empty">Nenhum atendimento registrado.</div>}
    </div>
  </RecordSection>;
}

function Documents({ client, items, onChanged }: { client: ClientDetail; items: ClientDocument[]; onChanged: () => void }) {
  const [title, setTitle] = useState("");
  const [documentType, setDocumentType] = useState<ClientDocument["document_type"]>("personal");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const remove = useMutation({ mutationFn: (id: number) => deleteClientRecord("documents", id), onSuccess: onChanged });
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Escolha um arquivo primeiro.");
      const extensions: Record<string, string> = {
        pdf: "application/pdf",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        png: "image/png",
        webp: "image/webp",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      const contentType = file.type || extensions[extension];
      if (!contentType || !Object.values(extensions).includes(contentType)) throw new Error("Formato não permitido. Use PDF, JPG, PNG, WEBP ou DOCX.");
      if (file.size > 25 * 1024 * 1024) throw new Error("O arquivo deve ter até 25 MB.");
      const uploadUrl = await requestUploadUrl({
        client_id: client.id,
        title: title.trim() || file.name,
        document_type: documentType,
        name: file.name,
        size: file.size,
        contentType,
        notes: notes.trim() || null,
      });
      const response = await fetch(uploadUrl.uploadURL, { method: "PUT", headers: { "Content-Type": contentType }, body: file });
      if (!response.ok) throw new Error("O arquivo não foi enviado. Tente novamente.");
      return completeClientDocumentUpload(client.id, uploadUrl.documentId);
    },
    onSuccess: () => {
      onChanged();
      setTitle("");
      setNotes("");
      setFile(null);
      setError("");
    },
    onError: (reason) => setError(messageFromError(reason)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!file) return setError("Escolha um arquivo para enviar.");
    upload.mutate();
  };
  return <RecordSection>
    <RecordHeader title="Contratos, procurações e documentos" detail="Arquivos privados vinculados a este cliente. Limite de 25 MB por arquivo." />
    <form className="client-record-form" onSubmit={submit}>
      <div className="record-form-grid">
        <label className="field"><span>Categoria</span><select className="form-select sj-input" value={documentType} onChange={(event) => setDocumentType(event.target.value as ClientDocument["document_type"])}><option value="personal">Documento pessoal</option><option value="contract">Contrato</option><option value="power_of_attorney">Procuração</option><option value="other">Outro</option></select></label>
        <label className="field"><span>Nome para exibição</span><input className="form-control sj-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Ex.: Contrato de honorários" /></label>
        <label className="field"><span>Arquivo</span><input className="form-control sj-input file-input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
        <label className="field"><span>Observação</span><input className="form-control sj-input" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={4000} placeholder="Opcional" /></label>
      </div>
      {error && <p className="record-error" role="alert">{error}</p>}
      <button className="btn btn-primary btn-sm" disabled={upload.isPending}><Upload size={15} />{upload.isPending ? "Enviando arquivo…" : "Enviar documento"}</button>
    </form>
    <div className="record-list">
      {items.length ? items.map((item) => <article className="record-row" key={item.id}>
        <div className="timeline-mark"><FileText size={16} /></div>
        <div className="record-row-main"><strong>{item.title}</strong><span>{categoryLabel(item.document_type)} · {item.original_name} · {(item.size_bytes / 1024 / 1024).toFixed(1)} MB</span><small>Enviado em {dateLabel(item.created_at)}{item.notes ? ` · ${item.notes}` : ""}</small></div>
        <div className="record-row-actions"><a className="text-link" href={item.download_url} target="_blank" rel="noreferrer" aria-label={`Baixar ${item.title}`}>Baixar</a><DeleteButton label="Excluir documento" onClick={() => window.confirm(`Excluir o arquivo "${item.title}"?`) && remove.mutate(item.id)} /></div>
      </article>) : <div className="record-empty">Nenhum documento guardado.</div>}
    </div>
  </RecordSection>;
}

function Finances({ client, items, onChanged }: { client: ClientDetail; items: ClientFinancialEntry[]; onChanged: () => void }) {
  const [form, setForm] = useState<ClientFinancialEntryInput>({ entry_type: "charge", description: "", amount: 0, status: "open", due_date: "", paid_at: "", notes: "" });
  const [error, setError] = useState("");
  const create = useMutation({ mutationFn: (payload: ClientFinancialEntryInput) => createClientFinancialEntry(client.id, payload), onSuccess: () => { onChanged(); setForm({ entry_type: "charge", description: "", amount: 0, status: "open", due_date: "", paid_at: "", notes: "" }); } });
  const remove = useMutation({ mutationFn: (id: number) => deleteClientRecord("financial", id), onSuccess: onChanged });
  const totalCharges = items.filter((entry) => entry.entry_type === "charge" && entry.status !== "cancelled").reduce((sum, entry) => sum + Number(entry.amount), 0);
  const totalReceived = items.filter((entry) => entry.entry_type === "payment" && entry.status === "paid").reduce((sum, entry) => sum + Number(entry.amount), 0);
  const outstanding = items.filter((entry) => entry.entry_type === "charge" && entry.status === "open").reduce((sum, entry) => sum + Number(entry.amount), 0);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.description.trim() || Number(form.amount) <= 0) return setError("Informe uma descrição e um valor maior que zero.");
    create.mutate({ ...form, description: form.description.trim(), amount: Number(form.amount), due_date: form.due_date || null, paid_at: form.paid_at || null, notes: form.notes?.trim() || null }, { onError: (reason) => setError(messageFromError(reason)) });
  };
  return <RecordSection>
    <RecordHeader title="Histórico financeiro" detail="Cobranças, pagamentos e estornos registrados para o cliente." />
    <div className="finance-summary"><div><span>Total de cobranças</span><strong>{money(totalCharges)}</strong></div><div><span>Recebido</span><strong>{money(totalReceived)}</strong></div><div><span>Em aberto</span><strong>{money(outstanding)}</strong></div></div>
    <form className="client-record-form" onSubmit={submit}>
      <div className="record-form-grid">
        <label className="field"><span>Tipo</span><select className="form-select sj-input" value={form.entry_type} onChange={(event) => setForm({ ...form, entry_type: event.target.value as ClientFinancialEntryInput["entry_type"] })}><option value="charge">Cobrança</option><option value="payment">Pagamento</option><option value="refund">Estorno</option></select></label>
        <label className="field"><span>Descrição</span><input className="form-control sj-input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required maxLength={180} placeholder="Ex.: Honorários mensais" /></label>
        <label className="field"><span>Valor (R$)</span><input className="form-control sj-input" type="number" min="0.01" step="0.01" value={form.amount || ""} onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} required /></label>
        <label className="field"><span>Status</span><select className="form-select sj-input" value={form.status ?? "open"} onChange={(event) => setForm({ ...form, status: event.target.value as ClientFinancialEntryInput["status"] })}><option value="open">Em aberto</option><option value="paid">Pago</option><option value="cancelled">Cancelado</option></select></label>
        <label className="field"><span>Vencimento</span><input className="form-control sj-input" type="date" value={form.due_date ?? ""} onChange={(event) => setForm({ ...form, due_date: event.target.value })} /></label>
        <label className="field"><span>Data do pagamento</span><input className="form-control sj-input" type="date" value={form.paid_at ?? ""} onChange={(event) => setForm({ ...form, paid_at: event.target.value })} /></label>
      </div>
      <label className="field"><span>Observação do lançamento</span><textarea className="form-control sj-input" rows={2} value={form.notes ?? ""} onChange={(event) => setForm({ ...form, notes: event.target.value })} maxLength={4000} /></label>
      {error && <p className="record-error" role="alert">{error}</p>}
      <button className="btn btn-primary btn-sm" disabled={create.isPending}><Plus size={15} />{create.isPending ? "Salvando…" : "Adicionar lançamento"}</button>
    </form>
    <div className="record-list">
      {items.length ? items.map((item) => <article className="record-row" key={item.id}>
        <div className={`finance-marker ${item.entry_type}`}><HandCoins size={16} /></div>
        <div className="record-row-main"><div className="record-title-line"><strong>{item.description}</strong><span className="record-pill">{categoryLabel(item.entry_type)}</span><span className="record-pill">{categoryLabel(item.status)}</span></div><span>{item.due_date ? `Vencimento ${dateLabel(item.due_date)}` : "Sem vencimento"}{item.paid_at ? ` · Pago em ${dateLabel(item.paid_at)}` : ""}</span>{item.notes && <small>{item.notes}</small>}</div>
        <strong className="finance-amount">{money(Number(item.amount))}</strong>
        <DeleteButton label="Excluir lançamento" onClick={() => window.confirm(`Excluir o lançamento "${item.description}"?`) && remove.mutate(item.id)} />
      </article>) : <div className="record-empty">Nenhum lançamento financeiro.</div>}
    </div>
  </RecordSection>;
}

function Notes({ client, items, onChanged }: { client: ClientDetail; items: ClientInternalNote[]; onChanged: () => void }) {
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const create = useMutation({ mutationFn: (payload: ClientInternalNoteInput) => createClientInternalNote(client.id, payload), onSuccess: () => { onChanged(); setContent(""); } });
  const remove = useMutation({ mutationFn: (id: number) => deleteClientRecord("notes", id), onSuccess: onChanged });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (content.trim().length < 2) return setError("Escreva uma observação antes de salvar.");
    create.mutate({ content: content.trim() }, { onError: (reason) => setError(messageFromError(reason)) });
  };
  return <RecordSection>
    <RecordHeader title="Observações internas" detail="Notas visíveis somente para pessoas autenticadas no sistema." />
    <form className="client-record-form" onSubmit={submit}>
      <label className="field"><span>Nova observação</span><textarea className="form-control sj-input" rows={4} value={content} onChange={(event) => setContent(event.target.value)} maxLength={4000} placeholder="Registre informações internas importantes sobre o cliente." /></label>
      {error && <p className="record-error" role="alert">{error}</p>}
      <button className="btn btn-primary btn-sm" disabled={create.isPending}><Plus size={15} />{create.isPending ? "Salvando…" : "Salvar observação"}</button>
    </form>
    <div className="record-list">
      {items.length ? items.map((item) => <article className="record-row record-note" key={item.id}>
        <div className="timeline-mark"><StickyNote size={16} /></div>
        <div className="record-row-main"><p>{item.content}</p><time>{dateLabel(item.created_at, true)}</time></div>
        <DeleteButton label="Excluir observação" onClick={() => window.confirm("Excluir esta observação interna?") && remove.mutate(item.id)} />
      </article>) : <div className="record-empty">Nenhuma observação interna.</div>}
    </div>
  </RecordSection>;
}

export default function ClientRecords({ client, onChanged }: Props) {
  const [active, setActive] = useState<SectionKey>("representatives");
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: getGetClientQueryKey(client.id) });
    onChanged();
  };
  const records = {
    representatives: client.representatives ?? [],
    interactions: client.interactions ?? [],
    documents: client.documents ?? [],
    financial: client.financial ?? [],
    notes: client.notes_history ?? [],
  };
  return <section className="client-records-section" aria-label="Histórico e arquivos do cliente">
    <div className="client-record-tabs" role="tablist" aria-label="Seções da ficha do cliente">
      {sections.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={active === id} className={`client-record-tab ${active === id ? "active" : ""}`} onClick={() => setActive(id)} data-testid={`client-record-tab-${id}`}><Icon size={16} /><span>{label}</span><b>{records[id].length}</b></button>)}
    </div>
    {active === "representatives" && <Representatives client={client} items={records.representatives} onChanged={refresh} />}
    {active === "interactions" && <Interactions client={client} items={records.interactions} onChanged={refresh} />}
    {active === "documents" && <Documents client={client} items={records.documents} onChanged={refresh} />}
    {active === "financial" && <Finances client={client} items={records.financial} onChanged={refresh} />}
    {active === "notes" && <Notes client={client} items={records.notes} onChanged={refresh} />}
  </section>;
}
