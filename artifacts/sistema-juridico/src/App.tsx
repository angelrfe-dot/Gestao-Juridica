import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Link, Route, Switch, useLocation, useParams } from 'wouter';
import $ from 'jquery';
import {
  Activity, Archive, ArrowRight, BriefcaseBusiness, CalendarDays, Check, ChevronDown,
  ClipboardCheck, Clock3, FileText, Filter, LayoutDashboard, LogOut, Menu, MoreHorizontal,
  Pencil, Plus, Search, ShieldCheck, Trash2, UserRound, UsersRound, X, AlertTriangle
} from 'lucide-react';
import {
  getGetDashboardSummaryQueryKey, useGetDashboardSummary,
  getListClientsQueryKey, useListClients, useCreateClient, getGetClientQueryKey, useGetClient,
  useUpdateClient, useDeleteClient, getListProcessesQueryKey, useListProcesses, useCreateProcess,
  getGetProcessQueryKey, useGetProcess, useUpdateProcess, useDeleteProcess,
  getListTasksQueryKey, useListTasks, useCreateTask, useUpdateTask, useDeleteTask,
  getListDeadlinesQueryKey, useListDeadlines, useCreateDeadline, useUpdateDeadline, useDeleteDeadline,
  getListAppointmentsQueryKey, useListAppointments, useCreateAppointment, useUpdateAppointment,
  useDeleteAppointment
} from '@workspace/api-client-react';
import type {
  Client, ClientDetail, Process, ProcessDetail, Task, Deadline, Appointment,
  ClientInput, ProcessInput, TaskInput, DeadlineInput, AppointmentInput
} from '@workspace/api-client-react';
import { useAuth } from '@workspace/replit-auth-web';
import ClientRecords from '@/components/client-records';
import {
  formatBrazilianDocument, formatBrazilianPhone, isValidBrazilianDocument,
  isValidBrazilianEmail, isValidBrazilianPhone, type BrazilianPersonType
} from '@/lib/br-form-validation';
import NotFound from '@/pages/not-found';
import { ErrorBoundary } from '@/components/error-boundary';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } });

const palette = {
  navy: '#27364d',
  ink: '#202d3d',
  gold: '#d5ad5a',
  cream: '#f6f1e8',
};

function errorStatus(error: unknown) {
  const e = error as { status?: number; response?: { status?: number } };
  return e?.status ?? e?.response?.status;
}

function invalidate(qc: ReturnType<typeof useQueryClient>, keys: ReadonlyArray<ReadonlyArray<unknown>>) {
  keys.forEach((queryKey) => qc.invalidateQueries({ queryKey }));
}

function formatDate(value?: string | null, withTime = false) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('pt-BR', withTime ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatMoney(value?: number | null) {
  if (value === null || value === undefined) return '—';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const labels: Record<string, string> = {
  active: 'Ativo', inactive: 'Inativo', archived: 'Arquivado', closed: 'Encerrado',
  pre_registration: 'Pré-cadastro', analysis: 'Em análise', suspended: 'Suspenso',
  awaiting_decision: 'Aguardando decisão', sentence: 'Sentença', appeal: 'Recurso',
  agreement: 'Acordo', todo: 'A fazer', in_progress: 'Em andamento', waiting: 'Aguardando',
  done: 'Concluído', cancelled: 'Cancelado', pending: 'Pendente', overdue: 'Atrasado',
  urgent: 'Urgente', high: 'Alta', normal: 'Normal', low: 'Baixa', scheduled: 'Agendado',
  completed: 'Realizado', meeting: 'Reunião', hearing: 'Audiência', consultation: 'Consulta',
  return: 'Retorno', appointment: 'Compromisso', task: 'Tarefa', internal_event: 'Evento interno',
};

function statusLabel(value?: string | null) { return value ? labels[value] ?? value : '—'; }

function Badge({ value, tone = 'default' }: { value?: string | null; tone?: 'default' | 'warning' | 'danger' | 'success' }) {
  const cls = tone === 'warning' ? 'badge-warm' : tone === 'danger' ? 'badge-danger' : tone === 'success' ? 'badge-success' : '';
  return <span className={`sj-badge ${cls}`} data-testid={`status-${value ?? 'empty'}`}>{statusLabel(value)}</span>;
}

function LoadingRows({ count = 4 }: { count?: number }) {
  return <div className="loading-stack" data-testid="loading-state">{Array.from({ length: count }).map((_, i) => <div className="skeleton-row" key={i}><span /><span /><span /></div>)}</div>;
}

function ErrorState({ message = 'Não foi possível carregar os dados.', onRetry }: { message?: string; onRetry?: () => void }) {
  return <div className="empty-state error-state" data-testid="error-state"><AlertTriangle size={22} /><strong>Algo não saiu como esperado</strong><p>{message}</p>{onRetry && <button className="btn btn-outline-primary btn-sm" onClick={onRetry} data-testid="button-retry">Tentar novamente</button>}</div>;
}

function EmptyState({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return <div className="empty-state" data-testid="empty-state"><div className="empty-mark"><FileText size={20} /></div><strong>{title}</strong><p>{detail}</p>{action}</div>;
}

function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()} data-testid="modal-backdrop">
    <div className={`sj-modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">
      <div className="modal-head"><div><span className="eyebrow">Workspace</span><h2>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar" data-testid="button-close-modal"><X size={18} /></button></div>
      {children}
    </div>
  </div>;
}

function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string }) {
  return <label className={`field ${error ? 'has-error' : ''}`}><span>{label}</span>{children}{error ? <small className="field-error" role="alert">{error}</small> : hint && <small>{hint}</small>}</label>;
}

function TextInput({ value, onChange, placeholder, type = 'text', required = false, autoComplete, testId, invalid, inputMode, maxLength }: { value: string; onChange: (value: string) => void; placeholder?: string; type?: string; required?: boolean; autoComplete?: string; testId: string; invalid?: boolean; inputMode?: 'text' | 'email' | 'tel' | 'numeric'; maxLength?: number }) {
  return <input className="form-control sj-input" type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} required={required} autoComplete={autoComplete} data-testid={testId} aria-invalid={invalid || undefined} inputMode={inputMode} maxLength={maxLength} />;
}

function SelectInput({ value, onChange, options, testId, invalid }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; testId: string; invalid?: boolean }) {
  return <select className="form-select sj-input" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} aria-invalid={invalid || undefined}>{options.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}</select>;
}

function PageHeader({ eyebrow, title, detail, action }: { eyebrow: string; title: string; detail?: string; action?: ReactNode }) {
  return <header className="page-header" data-testid="page-header"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>{action}</header>;
}

const navItems = [
  { href: '/', label: 'Visão geral', icon: LayoutDashboard },
  { href: '/clients', label: 'Clientes', icon: UsersRound },
  { href: '/processes', label: 'Processos', icon: BriefcaseBusiness },
  { href: '/deadlines', label: 'Prazos', icon: Clock3 },
  { href: '/tasks', label: 'Tarefas', icon: ClipboardCheck },
  { href: '/agenda', label: 'Agenda', icon: CalendarDays },
];

type ShellUser = { name: string; email: string; role: string };

function Shell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const { logout } = useAuth();
  const qc = useQueryClient();
  useEffect(() => {
    $('[data-progressive]').addClass('is-ready');
  }, [location]);
  const doLogout = () => { qc.clear(); logout(); };
  return <div className="app-shell" data-progressive>
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-seal"><ShieldCheck size={19} /></div><div><strong>Âncora</strong><small>gestão jurídica</small></div></div>
      <div className="workspace-note"><span>ESCRITÓRIO</span><strong>Martins, Prado & Associados</strong></div>
      <nav className="main-nav">{navItems.map((item) => { const Icon = item.icon; const active = item.href === '/' ? location === '/' : location.startsWith(item.href); return <Link href={item.href} className={`nav-item ${active ? 'active' : ''}`} onClick={() => setOpen(false)} key={item.href} data-testid={`link-nav-${item.label.toLowerCase().replace(' ', '-')}`}><Icon size={18} /><span>{item.label}</span>{item.href === '/deadlines' && <span className="nav-pip">4</span>}</Link>; })}</nav>
      <div className="sidebar-footer"><div className="secure-note"><span className="secure-dot" />Dados protegidos e sincronizados</div><div className="user-row"><div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div><div><strong data-testid="text-user-name">{user.name}</strong><small>{user.role}</small></div><button className="icon-button inverse" onClick={doLogout} title="Sair" data-testid="button-logout"><LogOut size={16} /></button></div></div>
    </aside>
    <main className="main-content"><div className="mobile-top"><button className="icon-button" onClick={() => setOpen(!open)} data-testid="button-open-menu"><Menu size={20} /></button><strong>Âncora</strong></div>{children}</main>
  </div>;
}

function Login({ onLogin }: { onLogin: () => void }) {
  const authError = new URLSearchParams(window.location.search).get('authError');
  const errorMessage = authError === 'session'
    ? 'A sessão de acesso expirou. Inicie novamente.'
    : authError === 'provider'
      ? 'O provedor de acesso recusou a solicitação. Confira a configuração de autenticação do projeto.'
      : '';
  return <div className="login-page"><div className="login-aside"><div className="brand login-brand"><div className="brand-seal"><ShieldCheck size={19} /></div><div><strong>Âncora</strong><small>gestão jurídica</small></div></div><div className="login-quote"><span>Uma boa prática começa<br />com o próximo passo claro.</span><small>Workspace operacional para equipes jurídicas brasileiras.</small></div><div className="login-aside-footer"><span>ÂNCORA / 2025</span><span>LGPD • PRIVADO</span></div></div><div className="login-form-wrap"><div className="login-form-card"><div className="eyebrow">Acesso do escritório</div><h1>Entre com segurança.</h1><p>Use a conta autorizada para este espaço.</p>{errorMessage && <div className="form-error" role="alert" data-testid="status-login-error">{errorMessage}</div>}<button className="btn btn-primary btn-lg w-100 mt-2" onClick={onLogin} data-testid="button-submit-login">Continuar para entrar<ArrowRight size={17} /></button><div className="login-help"><span>Ambiente restrito</span><span className="secure-dot" />Sessão segura</div></div></div></div>;
}

function AuthGate() {
  const [location, setLocation] = useLocation();
  const auth = useAuth();
  useEffect(() => { if (auth.user && location === '/login') setLocation('/'); }, [auth.user, location, setLocation]);
  if (auth.isLoading) return <div className="login-page"><div className="login-form-wrap"><div className="login-form-card"><div className="eyebrow">Acesso do escritório</div><h1>Verificando acesso.</h1><p>Carregando sua sessão segura.</p><LoadingRows count={2} /></div></div></div>;
  if (!auth.user) return <Login onLogin={auth.login} />;
  const name = [auth.user.firstName, auth.user.lastName].filter(Boolean).join(' ') || auth.user.email || 'Usuário';
  const user = { name, email: auth.user.email ?? '', role: 'Equipe jurídica' };
  return <Shell user={user} children={<PrivateRoutes />} />;
}

function Dashboard() {
  const qc = useQueryClient();
  const [, setLocation] = useLocation();
  const summary = useGetDashboardSummary({ query: { queryKey: getGetDashboardSummaryQueryKey() } });
  useEffect(() => { if (errorStatus(summary.error) === 401) { qc.clear(); setLocation('/login'); } }, [summary.error, qc, setLocation]);
  if (summary.isLoading) return <div className="content-pad"><PageHeader eyebrow="Visão geral" title="Bom dia" detail="Preparando a sua agenda de trabalho." /><LoadingRows count={5} /></div>;
  if (summary.error || !summary.data) return <div className="content-pad"><ErrorState onRetry={() => summary.refetch()} /></div>;
  const s = summary.data;
  const metrics = [{ label: 'Clientes ativos', value: s.clients_active, total: s.clients_total, icon: UsersRound, accent: 'blue' }, { label: 'Processos em curso', value: s.processes_active, total: s.processes_total, icon: BriefcaseBusiness, accent: 'gold' }, { label: 'Prazos em aberto', value: s.deadlines_open, total: s.deadlines_open + s.deadlines_overdue, icon: Clock3, accent: 'red' }, { label: 'Tarefas pendentes', value: s.tasks_open, total: null, icon: ClipboardCheck, accent: 'green' }];
  return <div className="content-pad"><PageHeader eyebrow="Terça-feira, 18 de junho" title="Bom dia, equipe." detail="Aqui está o que merece a sua atenção hoje." action={<Link href="/agenda" className="btn btn-outline-primary" data-testid="link-open-agenda"><CalendarDays size={16} /> Abrir agenda</Link>} /><section className="metric-grid">{metrics.map((m) => { const Icon = m.icon; return <div className={`metric-card accent-${m.accent}`} key={m.label} data-testid={`metric-${m.label.toLowerCase().replaceAll(' ', '-')}`}><div className="metric-icon"><Icon size={18} /></div><div className="metric-value">{m.value}</div><div className="metric-label">{m.label}</div>{m.total !== null && <div className="metric-foot"><span>{m.total} no total</span><span className="metric-bar"><i style={{ width: `${Math.min(100, (m.value / Math.max(1, m.total)) * 100)}%` }} /></span></div>}</div>; })}</section><div className="dashboard-grid"><section className="panel focus-panel"><div className="panel-head"><div><div className="eyebrow">Prioridade de hoje</div><h2>Próximos prazos</h2></div><Link href="/deadlines" className="text-link" data-testid="link-all-deadlines">Ver todos <ArrowRight size={14} /></Link></div>{s.upcoming_deadlines.length ? <div className="deadline-list">{s.upcoming_deadlines.slice(0, 5).map((d) => <Link href={d.process_id ? `/processes/${d.process_id}` : '/deadlines'} className="deadline-row" key={d.id} data-testid={`row-upcoming-deadline-${d.id}`}><div className={`date-tile ${d.status === 'overdue' ? 'late' : ''}`}><strong>{new Date(d.due_date).getDate()}</strong><small>{new Date(d.due_date).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</small></div><div className="row-main"><strong>{d.description}</strong><span>{d.client_name || 'Sem cliente'} {d.process_number ? `· ${d.process_number}` : ''}</span></div><Badge value={d.status} tone={d.status === 'overdue' ? 'danger' : d.priority === 'urgent' ? 'warning' : 'default'} /><ArrowRight size={15} className="row-arrow" /></Link>)}</div> : <EmptyState title="Nenhum prazo próximo" detail="Sua agenda está respirando bem." />}</section><section className="panel"><div className="panel-head"><div><div className="eyebrow">Na agenda</div><h2>Compromissos de hoje</h2></div><Link href="/agenda" className="text-link" data-testid="link-today-agenda">Agenda <ArrowRight size={14} /></Link></div>{s.upcoming_appointments.length ? <div className="appointment-list">{s.upcoming_appointments.slice(0, 4).map((a) => <Link href="/agenda" className="appointment-row" key={a.id} data-testid={`row-appointment-${a.id}`}><div className="time-label">{new Date(a.starts_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div><div><strong>{a.title}</strong><span>{statusLabel(a.kind)} {a.location ? `· ${a.location}` : ''}</span></div><span className={`appointment-dot ${a.kind === 'hearing' ? 'hearing' : ''}`} /></Link>)}</div> : <EmptyState title="Agenda livre por enquanto" detail="Adicione uma reunião, audiência ou compromisso." action={<Link href="/agenda" className="btn btn-sm btn-outline-primary" data-testid="link-add-agenda">Adicionar</Link>} />}</section></div><section className="activity-strip"><div className="panel-head"><div><div className="eyebrow">Rastro da operação</div><h2>Atividade recente</h2></div><Activity size={18} className="muted-icon" /></div><div className="activity-list">{s.recent_activity.slice(0, 5).map((a, i) => <div className="activity-row" key={`${a.created_at}-${i}`} data-testid={`activity-${i}`}><span className="activity-line" /><div><strong>{a.label}</strong><span>{a.description}</span></div><time>{formatDate(a.created_at, true)}</time></div>)}</div></section></div>;
}

function ClientForm({ initial, onClose, onSaved }: { initial?: Client | ClientDetail; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient(); const create = useCreateClient(); const update = useUpdateClient();
  const detail = initial as ClientDetail | undefined;
  const [form, setForm] = useState<ClientInput>({
    person_type: initial?.person_type ?? 'individual',
    name: initial?.name ?? '',
    document: initial?.document ?? '',
    email: initial?.email ?? '',
    phone: initial?.phone ?? '',
    rg: detail?.rg ?? '',
    birth_date: detail?.birth_date ?? '',
    marital_status: detail?.marital_status ?? '',
    profession: detail?.profession ?? '',
    whatsapp: detail?.whatsapp ?? '',
    zip_code: detail?.zip_code ?? '',
    address: detail?.address ?? '',
    address_number: detail?.address_number ?? '',
    complement: detail?.complement ?? '',
    district: detail?.district ?? '',
    city: initial?.city ?? '',
    state: initial?.state ?? '',
    notes: detail?.notes ?? '',
    status: initial?.status ?? 'active',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const set = (key: keyof ClientInput, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const personType = form.person_type as BrazilianPersonType;
  const documentLabel = personType === 'individual' ? 'CPF' : 'CNPJ';
  const documentPlaceholder = personType === 'individual' ? '000.000.000-00' : '00.000.000/0000-00';
  const setPersonType = (value: string) => {
    const nextType = value as BrazilianPersonType;
    setForm((old) => ({
      ...old,
      person_type: nextType,
      document: formatBrazilianDocument(old.document ?? '', nextType),
    }));
    setErrors((old) => ({ ...old, document: '' }));
  };
  const validateForm = () => {
    const nextErrors: Record<string, string> = {};
    const document = (form.document ?? '').trim();
    const email = (form.email ?? '').trim();
    const phone = (form.phone ?? '').trim();
    const documentChanged = !initial || document !== (initial.document ?? '') || form.person_type !== initial.person_type;
    const emailChanged = !initial || email !== (initial.email ?? '');
    const phoneChanged = !initial || phone !== (initial.phone ?? '');

    if (!form.name.trim()) nextErrors.name = 'Informe o nome ou a razão social.';
    if (document && documentChanged && !isValidBrazilianDocument(document, personType)) {
      nextErrors.document = `Informe um ${documentLabel} válido.`;
    }
    if (email && emailChanged && !isValidBrazilianEmail(email)) {
      nextErrors.email = 'Informe um e-mail válido.';
    }
    if (phone && phoneChanged && !isValidBrazilianPhone(phone)) {
      nextErrors.phone = 'Informe um telefone brasileiro com DDD válido.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateForm()) return;
    const normalizeOptional = (value?: string | null) => value?.trim() || null;
    const cleanDocument = normalizeOptional(form.document);
    const cleanEmail = normalizeOptional(form.email);
    const cleanPhone = normalizeOptional(form.phone);
    const payload = {
      ...form,
      name: form.name.trim(),
      document: initial && cleanDocument === (initial.document ?? '') ? initial.document : cleanDocument?.toUpperCase() ?? null,
      email: initial && cleanEmail === (initial.email ?? '') ? initial.email : cleanEmail?.toLowerCase() ?? null,
      phone: initial && cleanPhone === (initial.phone ?? '') ? initial.phone : cleanPhone,
      rg: normalizeOptional(form.rg),
      birth_date: normalizeOptional(form.birth_date),
      marital_status: normalizeOptional(form.marital_status),
      profession: normalizeOptional(form.profession),
      whatsapp: normalizeOptional(form.whatsapp),
      zip_code: normalizeOptional(form.zip_code),
      address: normalizeOptional(form.address),
      address_number: normalizeOptional(form.address_number),
      complement: normalizeOptional(form.complement),
      district: normalizeOptional(form.district),
      city: normalizeOptional(form.city),
      state: normalizeOptional(form.state?.toUpperCase()),
      notes: normalizeOptional(form.notes),
    };
    const done = () => { invalidate(qc, [getListClientsQueryKey(), getGetDashboardSummaryQueryKey(), ...(initial ? [getGetClientQueryKey(initial.id)] : [])]); onSaved(); };
    const failed = (error: unknown) => {
      const detail = error as { data?: { error?: string }; message?: string };
      setSubmitError(detail?.data?.error || detail?.message || 'Não foi possível salvar o cliente. Tente novamente.');
    };
    initial
      ? update.mutate({ id: initial.id, data: payload }, { onSuccess: done, onError: failed })
      : create.mutate({ data: payload }, { onSuccess: done, onError: failed });
  };
  const pending = create.isPending || update.isPending;
  return <Modal title={initial ? 'Editar cliente' : 'Novo cliente'} onClose={onClose} wide>
    <form onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Nome completo / razão social" error={errors.name}>
          <TextInput value={form.name} onChange={(v) => { set('name', v); setErrors((old) => ({ ...old, name: '' })); }} placeholder="Ex.: Helena Duarte" required invalid={!!errors.name} autoComplete="name" testId="input-client-name" />
        </Field>
        <Field label="Tipo">
          <SelectInput value={form.person_type} onChange={setPersonType} options={[{ value: 'individual', label: 'Pessoa física' }, { value: 'company', label: 'Pessoa jurídica' }]} testId="select-client-person-type" />
        </Field>
        <Field label={documentLabel} hint={personType === 'company' ? 'Aceita CNPJ numérico ou alfanumérico.' : 'Digite apenas os números ou cole o CPF.'} error={errors.document}>
          <TextInput value={form.document ?? ''} onChange={(v) => { set('document', formatBrazilianDocument(v, personType)); setErrors((old) => ({ ...old, document: '' })); }} placeholder={documentPlaceholder} invalid={!!errors.document} inputMode={personType === 'individual' ? 'numeric' : 'text'} maxLength={personType === 'individual' ? 14 : 18} testId="input-client-document" />
        </Field>
        <Field label="E-mail" hint="Opcional; será salvo em letras minúsculas." error={errors.email}>
          <TextInput value={form.email ?? ''} onChange={(v) => { set('email', v); setErrors((old) => ({ ...old, email: '' })); }} type="email" placeholder="cliente@email.com" autoComplete="email" invalid={!!errors.email} maxLength={190} testId="input-client-email" />
        </Field>
        <Field label="Telefone" hint="Digite com DDD; também aceita +55." error={errors.phone}>
          <TextInput value={form.phone ?? ''} onChange={(v) => { set('phone', formatBrazilianPhone(v)); setErrors((old) => ({ ...old, phone: '' })); }} placeholder="(11) 98765-4321" autoComplete="tel" inputMode="tel" invalid={!!errors.phone} maxLength={20} testId="input-client-phone" />
        </Field>
        <Field label="WhatsApp"><TextInput value={form.whatsapp ?? ''} onChange={(v) => set('whatsapp', formatBrazilianPhone(v))} placeholder="(11) 98765-4321" autoComplete="tel" inputMode="tel" maxLength={20} testId="input-client-whatsapp" /></Field>
        {personType === 'individual' && <>
          <Field label="RG"><TextInput value={form.rg ?? ''} onChange={(v) => set('rg', v)} maxLength={40} placeholder="Número do RG" testId="input-client-rg" /></Field>
          <Field label="Data de nascimento"><TextInput value={form.birth_date ?? ''} onChange={(v) => set('birth_date', v)} type="date" testId="input-client-birth-date" /></Field>
          <Field label="Estado civil"><TextInput value={form.marital_status ?? ''} onChange={(v) => set('marital_status', v)} maxLength={40} placeholder="Opcional" testId="input-client-marital-status" /></Field>
          <Field label="Profissão"><TextInput value={form.profession ?? ''} onChange={(v) => set('profession', v)} maxLength={100} placeholder="Opcional" testId="input-client-profession" /></Field>
        </>}
        <Field label="CEP"><TextInput value={form.zip_code ?? ''} onChange={(v) => set('zip_code', v.replace(/\D/g, '').slice(0, 8))} placeholder="00000-000" inputMode="numeric" maxLength={9} autoComplete="postal-code" testId="input-client-zip-code" /></Field>
        <Field label="Endereço"><TextInput value={form.address ?? ''} onChange={(v) => set('address', v)} maxLength={180} placeholder="Rua, avenida..." autoComplete="street-address" testId="input-client-address" /></Field>
        <Field label="Número"><TextInput value={form.address_number ?? ''} onChange={(v) => set('address_number', v)} maxLength={20} placeholder="Nº" testId="input-client-address-number" /></Field>
        <Field label="Complemento"><TextInput value={form.complement ?? ''} onChange={(v) => set('complement', v)} maxLength={100} placeholder="Sala, conjunto, bloco..." testId="input-client-complement" /></Field>
        <Field label="Bairro"><TextInput value={form.district ?? ''} onChange={(v) => set('district', v)} maxLength={100} placeholder="Bairro" autoComplete="address-level3" testId="input-client-district" /></Field>
        <Field label="Cidade"><TextInput value={form.city ?? ''} onChange={(v) => set('city', v)} placeholder="São Paulo" autoComplete="address-level2" testId="input-client-city" /></Field>
        <Field label="Estado"><TextInput value={form.state ?? ''} onChange={(v) => set('state', v.toUpperCase().slice(0, 2))} placeholder="SP" autoComplete="address-level1" maxLength={2} testId="input-client-state" /></Field>
        <Field label="Status"><SelectInput value={form.status ?? 'active'} onChange={(v) => set('status', v)} options={[{ value: 'active', label: 'Ativo' }, { value: 'inactive', label: 'Inativo' }]} testId="select-client-status" /></Field>
      </div>
      <Field label="Observações gerais"><textarea className="form-control sj-input" rows={3} value={form.notes ?? ''} onChange={(event) => set('notes', event.target.value)} maxLength={4000} placeholder="Informações complementares sobre o cadastro" data-testid="input-client-notes" /></Field>
      {submitError && <div className="form-error" role="alert" data-testid="status-client-error">{submitError}</div>}
      <div className="modal-actions"><button type="button" className="btn btn-link" onClick={onClose} data-testid="button-cancel-client">Cancelar</button><button className="btn btn-primary" disabled={pending} data-testid="button-save-client">{pending ? 'Salvando…' : initial ? 'Salvar alterações' : 'Cadastrar cliente'}</button></div>
    </form>
  </Modal>;
}

function Clients() {
  const [q, setQ] = useState(''); const [modal, setModal] = useState<'new' | Client | null>(null); const [status, setStatus] = useState(''); const [, setLocation] = useLocation(); const qc = useQueryClient();
  const query = useListClients({ q: q || undefined, status: (status || undefined) as 'active' | 'inactive' | undefined }); const deactivate = useDeleteClient();
  const rows = query.data ?? [];
  const doDeactivate = (client: Client) => { if (window.confirm(`Desativar ${client.name}?`)) deactivate.mutate({ id: client.id }, { onSuccess: () => invalidate(qc, [getListClientsQueryKey(), getGetDashboardSummaryQueryKey()]) }); };
  return <div className="content-pad"><PageHeader eyebrow="Relacionamentos" title="Clientes" detail={`${rows.length} registros na sua carteira`} action={<button className="btn btn-primary" onClick={() => setModal('new')} data-testid="button-new-client"><Plus size={16} /> Novo cliente</button>} /><div className="toolbar"><div className="search-wrap"><Search size={17} /><input type="search" placeholder="Buscar por nome, CPF ou CNPJ" value={q} onChange={(e) => setQ(e.target.value)} data-testid="input-search-clients" /></div><div className="filter-wrap"><Filter size={15} /><select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="select-filter-clients"><option value="">Todos os status</option><option value="active">Ativos</option><option value="inactive">Inativos</option></select></div></div>{query.isLoading ? <LoadingRows /> : query.error ? <ErrorState onRetry={() => query.refetch()} /> : rows.length === 0 ? <EmptyState title="Nenhum cliente encontrado" detail={q ? 'Tente buscar por outro nome ou documento.' : 'Comece cadastrando o primeiro cliente da carteira.'} action={<button className="btn btn-primary btn-sm" onClick={() => setModal('new')} data-testid="button-empty-new-client">Cadastrar cliente</button>} /> : <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Cliente</th><th>Contato</th><th>Localização</th><th>Processos</th><th>Status</th><th /></tr></thead><tbody>{rows.map((c) => <tr key={c.id} data-testid={`row-client-${c.id}`}><td><Link href={`/clients/${c.id}`} className="table-primary" data-testid={`link-client-${c.id}`}><span className="table-avatar">{c.name.slice(0, 1)}</span><span><strong>{c.name}</strong><small>{c.document || 'Documento não informado'}</small></span></Link></td><td><span className="table-muted">{c.email || c.phone || 'Sem contato'}</span></td><td><span className="table-muted">{c.city ? `${c.city}${c.state ? `, ${c.state}` : ''}` : '—'}</span></td><td><span className="count-badge">{c.processes_count}</span></td><td><Badge value={c.status} tone={c.status === 'active' ? 'success' : 'default'} /></td><td><div className="row-actions"><button className="icon-button" onClick={() => setModal(c)} title="Editar cliente" data-testid={`button-edit-client-${c.id}`}><Pencil size={15} /></button><button className="icon-button danger-icon" onClick={() => doDeactivate(c)} title="Desativar cliente" data-testid={`button-deactivate-client-${c.id}`}><Archive size={15} /></button></div></td></tr>)}</tbody></table></div>}{modal && <ClientForm initial={modal === 'new' ? undefined : modal} onClose={() => setModal(null)} onSaved={() => setModal(null)} />}</div>;
}

function ClientDetailPage() {
  const { id } = useParams<{ id: string }>(); const numericId = Number(id); const query = useGetClient(numericId, { query: { enabled: Boolean(numericId), queryKey: getGetClientQueryKey(numericId) } }); const [edit, setEdit] = useState(false); const [, setLocation] = useLocation();
  if (query.isLoading) return <div className="content-pad"><LoadingRows count={5} /></div>; if (query.error || !query.data) return <div className="content-pad"><ErrorState message="Cliente não encontrado." onRetry={() => query.refetch()} /></div>;
  const c = query.data;
  return <div className="content-pad"><button className="back-link" onClick={() => setLocation('/clients')} data-testid="button-back-clients">← Clientes</button><PageHeader eyebrow="Ficha do cliente" title={c.name} detail={`${c.city || 'Brasil'}${c.document ? ` · ${c.document}` : ''}`} action={<div className="header-actions"><Badge value={c.status} tone={c.status === 'active' ? 'success' : 'default'} /><button className="btn btn-outline-primary" onClick={() => setEdit(true)} data-testid="button-edit-client-detail"><Pencil size={15} /> Editar ficha</button></div>} /><div className="detail-grid"><section className="panel"><div className="panel-head"><div><div className="eyebrow">Dados de contato</div><h2>Informações essenciais</h2></div><UserRound size={18} className="muted-icon" /></div><dl className="detail-list"><div><dt>Documento</dt><dd>{c.document || 'Não informado'}</dd></div><div><dt>E-mail</dt><dd>{c.email || 'Não informado'}</dd></div><div><dt>Telefone / WhatsApp</dt><dd>{[c.phone, c.whatsapp].filter(Boolean).join(' · ') || 'Não informado'}</dd></div><div><dt>Tipo</dt><dd>{c.person_type === 'individual' ? 'Pessoa física' : 'Pessoa jurídica'}</dd></div>{c.person_type === 'individual' && <><div><dt>RG</dt><dd>{c.rg || '—'}</dd></div><div><dt>Nascimento</dt><dd>{formatDate(c.birth_date)}</dd></div><div><dt>Estado civil</dt><dd>{c.marital_status || '—'}</dd></div><div><dt>Profissão</dt><dd>{c.profession || '—'}</dd></div></>}<div><dt>Cadastrado em</dt><dd>{formatDate(c.created_at)}</dd></div></dl></section><section className="panel"><div className="panel-head"><div><div className="eyebrow">Endereço</div><h2>Localização</h2></div><UserRound size={18} className="muted-icon" /></div><dl className="detail-list"><div><dt>Logradouro</dt><dd>{[c.address, c.address_number].filter(Boolean).join(', ') || '—'}</dd></div><div><dt>Complemento</dt><dd>{c.complement || '—'}</dd></div><div><dt>Bairro</dt><dd>{c.district || '—'}</dd></div><div><dt>CEP</dt><dd>{c.zip_code || '—'}</dd></div><div><dt>Cidade / UF</dt><dd>{[c.city, c.state].filter(Boolean).join(' / ') || '—'}</dd></div></dl></section></div><div className="detail-grid"><section className="panel"><div className="panel-head"><div><div className="eyebrow">Vínculos</div><h2>Processos do cliente</h2></div><Link href="/processes" className="text-link" data-testid="link-client-processes">Ver processos <ArrowRight size={14} /></Link></div>{c.processes?.length ? <div className="compact-list">{c.processes.map((p) => <Link href={`/processes/${p.id}`} className="compact-row" key={p.id} data-testid={`client-process-${p.id}`}><div><strong>{p.case_number}</strong><span>{p.area} · {p.court || 'Foro não informado'}</span></div><Badge value={p.status} /><ArrowRight size={15} /></Link>)}</div> : <EmptyState title="Sem processos vinculados" detail="Os processos deste cliente aparecerão aqui." />}</section><section className="panel"><div className="panel-head"><div><div className="eyebrow">Observações do cadastro</div><h2>Notas gerais</h2></div><FileText size={18} className="muted-icon" /></div><p className="client-general-notes">{c.notes || 'Nenhuma informação complementar.'}</p></section></div><div className="detail-grid"><section className="panel"><div className="panel-head"><div><div className="eyebrow">Execução</div><h2>Tarefas</h2></div><Link href="/tasks" className="text-link" data-testid="link-client-tasks">Abrir tarefas <ArrowRight size={14} /></Link></div><RelatedRows items={c.tasks ?? []} type="task" /></section><section className="panel"><div className="panel-head"><div><div className="eyebrow">Calendário processual</div><h2>Prazos</h2></div><Link href="/deadlines" className="text-link" data-testid="link-client-deadlines">Abrir prazos <ArrowRight size={14} /></Link></div><RelatedRows items={c.deadlines ?? []} type="deadline" /></section></div><ClientRecords client={c} onChanged={() => query.refetch()} />{edit && <ClientForm initial={c} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}</div>;
}

function RelatedRows({ items, type }: { items: (Task | Deadline)[]; type: 'task' | 'deadline' }) {
  if (!items.length) return <div className="mini-empty">Nada pendente por aqui.</div>;
  return <div className="compact-list">{items.slice(0, 4).map((item) => <div className="compact-row" key={item.id}><div><strong>{'title' in item ? item.title : item.description}</strong><span>{'due_date' in item && item.due_date ? `Vence ${formatDate(item.due_date)}` : statusLabel(item.status)}</span></div><Badge value={item.status} tone={item.status === 'overdue' ? 'danger' : item.status === 'done' ? 'success' : 'default'} /></div>)}</div>;
}

function ProcessForm({ initial, onClose, onSaved }: { initial?: Process | ProcessDetail; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient(); const create = useCreateProcess(); const update = useUpdateProcess(); const [form, setForm] = useState<ProcessInput>({ case_number: initial?.case_number ?? '', client_id: initial?.client_id ?? 0, area: initial?.area ?? '', court: initial?.court ?? '', venue: initial?.venue ?? '', jurisdiction: initial?.jurisdiction ?? '', status: initial?.status ?? 'analysis', priority: initial?.priority ?? 'normal', amount: initial?.amount ?? null, distribution_date: initial?.distribution_date ?? '', process_type: (initial as ProcessDetail)?.process_type ?? '', subject: (initial as ProcessDetail)?.subject ?? '', notes: (initial as ProcessDetail)?.notes ?? '' }); const clients = useListClients();
  const set = (key: keyof ProcessInput, value: string) => setForm((old) => ({ ...old, [key]: key === 'client_id' ? Number(value) : key === 'amount' ? (value ? Number(value) : null) : key === 'distribution_date' ? (value || null) : value }));
  const submit = (e: FormEvent) => { e.preventDefault(); if (!form.case_number || !form.client_id || !form.area) return; const done = () => { invalidate(qc, [getListProcessesQueryKey(), getGetDashboardSummaryQueryKey(), ...(initial ? [getGetProcessQueryKey(initial.id)] : [])]); onSaved(); }; initial ? update.mutate({ id: initial.id, data: form }, { onSuccess: done }) : create.mutate({ data: form }, { onSuccess: done }); };
  const pending = create.isPending || update.isPending;
  return <Modal title={initial ? 'Editar processo' : 'Novo processo'} onClose={onClose} wide><form onSubmit={submit}><div className="form-grid"><Field label="Número do processo"><TextInput value={form.case_number} onChange={(v) => set('case_number', v)} placeholder="0000000-00.0000.0.00.0000" required testId="input-process-number" /></Field><Field label="Cliente"><SelectInput value={String(form.client_id || '')} onChange={(v) => set('client_id', v)} options={[{ value: '', label: 'Selecione o cliente' }, ...(clients.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]} testId="select-process-client" /></Field><Field label="Área jurídica"><TextInput value={form.area} onChange={(v) => set('area', v)} placeholder="Cível, trabalhista…" required testId="input-process-area" /></Field><Field label="Status"><SelectInput value={form.status ?? 'analysis'} onChange={(v) => set('status', v)} options={['pre_registration', 'analysis', 'active', 'suspended', 'awaiting_decision', 'sentence', 'appeal', 'agreement', 'archived', 'closed'].map((v) => ({ value: v, label: statusLabel(v) }))} testId="select-process-status" /></Field><Field label="Prioridade"><SelectInput value={form.priority ?? 'normal'} onChange={(v) => set('priority', v)} options={['low', 'normal', 'high', 'urgent'].map((v) => ({ value: v, label: statusLabel(v) }))} testId="select-process-priority" /></Field><Field label="Tribunal / foro"><TextInput value={form.court ?? ''} onChange={(v) => set('court', v)} placeholder="TJSP" testId="input-process-court" /></Field><Field label="Vara"><TextInput value={form.venue ?? ''} onChange={(v) => set('venue', v)} placeholder="2ª Vara Cível" testId="input-process-venue" /></Field><Field label="Valor da causa"><TextInput value={form.amount?.toString() ?? ''} onChange={(v) => set('amount', v)} type="number" placeholder="0,00" testId="input-process-amount" /></Field><Field label="Distribuição"><TextInput value={form.distribution_date ?? ''} onChange={(v) => set('distribution_date', v)} type="date" testId="input-process-date" /></Field><Field label="Assunto"><TextInput value={form.subject ?? ''} onChange={(v) => set('subject', v)} placeholder="Resumo do objeto" testId="input-process-subject" /></Field></div><div className="modal-actions"><button type="button" className="btn btn-link" onClick={onClose} data-testid="button-cancel-process">Cancelar</button><button className="btn btn-primary" disabled={pending} data-testid="button-save-process">{pending ? 'Salvando…' : initial ? 'Salvar alterações' : 'Cadastrar processo'}</button></div></form></Modal>;
}

function Processes() {
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [modal, setModal] = useState<'new' | Process | null>(null); const qc = useQueryClient(); const [, setLocation] = useLocation(); const query = useListProcesses({ q: q || undefined, status: (status || undefined) as 'active' | undefined }); const archive = useDeleteProcess(); const rows = query.data ?? [];
  const doArchive = (p: Process) => { if (window.confirm(`Arquivar o processo ${p.case_number}?`)) archive.mutate({ id: p.id }, { onSuccess: () => invalidate(qc, [getListProcessesQueryKey(), getGetDashboardSummaryQueryKey()]) }); };
  return <div className="content-pad"><PageHeader eyebrow="Carteira processual" title="Processos" detail={`${rows.length} processos acompanhados`} action={<button className="btn btn-primary" onClick={() => setModal('new')} data-testid="button-new-process"><Plus size={16} /> Novo processo</button>} /><div className="toolbar"><div className="search-wrap"><Search size={17} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por número, cliente ou área" data-testid="input-search-processes" /></div><div className="filter-wrap"><Filter size={15} /><select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="select-filter-processes"><option value="">Todos os status</option>{['analysis', 'active', 'suspended', 'awaiting_decision', 'archived', 'closed'].map((v) => <option value={v} key={v}>{statusLabel(v)}</option>)}</select></div></div>{query.isLoading ? <LoadingRows /> : query.error ? <ErrorState onRetry={() => query.refetch()} /> : rows.length === 0 ? <EmptyState title="Carteira vazia" detail="Nenhum processo corresponde aos filtros atuais." action={<button className="btn btn-primary btn-sm" onClick={() => setModal('new')} data-testid="button-empty-new-process">Cadastrar processo</button>} /> : <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Processo</th><th>Cliente</th><th>Área / foro</th><th>Próximo prazo</th><th>Status</th><th>Prioridade</th><th /></tr></thead><tbody>{rows.map((p) => <tr key={p.id} data-testid={`row-process-${p.id}`}><td><Link href={`/processes/${p.id}`} className="table-primary" data-testid={`link-process-${p.id}`}><span className="case-mark"><FileText size={15} /></span><span><strong>{p.case_number}</strong><small>{p.distribution_date ? `Distribuído ${formatDate(p.distribution_date)}` : 'Data não informada'}</small></span></Link></td><td><span className="table-primary no-link"><strong>{p.client_name}</strong></span></td><td><span className="table-muted">{p.area}<br />{p.court || 'Foro não informado'}</span></td><td><span className={p.next_deadline && new Date(p.next_deadline) < new Date() ? 'date-danger' : 'table-muted'}>{formatDate(p.next_deadline)}</span></td><td><Badge value={p.status} /></td><td><Badge value={p.priority} tone={p.priority === 'urgent' ? 'danger' : p.priority === 'high' ? 'warning' : 'default'} /></td><td><div className="row-actions"><button className="icon-button" onClick={() => setModal(p)} title="Editar processo" data-testid={`button-edit-process-${p.id}`}><Pencil size={15} /></button><button className="icon-button danger-icon" onClick={() => doArchive(p)} title="Arquivar processo" data-testid={`button-archive-process-${p.id}`}><Archive size={15} /></button></div></td></tr>)}</tbody></table></div>}{modal && <ProcessForm initial={modal === 'new' ? undefined : modal} onClose={() => setModal(null)} onSaved={() => setModal(null)} />}</div>;
}

function ProcessDetailPage() {
  const { id } = useParams<{ id: string }>(); const numericId = Number(id); const query = useGetProcess(numericId, { query: { enabled: Boolean(numericId), queryKey: getGetProcessQueryKey(numericId) } }); const [, setLocation] = useLocation();
  if (query.isLoading) return <div className="content-pad"><LoadingRows count={5} /></div>; if (query.error || !query.data) return <div className="content-pad"><ErrorState message="Processo não encontrado." onRetry={() => query.refetch()} /></div>; const p = query.data;
  return <div className="content-pad"><button className="back-link" onClick={() => setLocation('/processes')} data-testid="button-back-processes">← Processos</button><PageHeader eyebrow="Detalhe do processo" title={p.case_number} detail={`${p.client_name} · ${p.area}`} action={<div className="header-actions"><Badge value={p.status} /><Link href="/tasks" className="btn btn-outline-primary" data-testid="link-process-tasks"><ClipboardCheck size={15} /> Nova tarefa</Link></div>} /><div className="process-hero"><div className="hero-stat"><span>Prioridade</span><Badge value={p.priority} tone={p.priority === 'urgent' ? 'danger' : 'warning'} /></div><div className="hero-stat"><span>Valor da causa</span><strong>{formatMoney(p.amount)}</strong></div><div className="hero-stat"><span>Próximo prazo</span><strong>{formatDate(p.next_deadline)}</strong></div><div className="hero-stat"><span>Responsável</span><strong>{p.responsible_name || 'Não atribuído'}</strong></div></div><div className="detail-grid"><section className="panel"><div className="panel-head"><div><div className="eyebrow">Linha de trabalho</div><h2>Tarefas vinculadas</h2></div><Link href="/tasks" className="text-link" data-testid="link-process-task-list">Ver tarefas <ArrowRight size={14} /></Link></div><RelatedRows items={p.tasks ?? []} type="task" /></section><section className="panel"><div className="panel-head"><div><div className="eyebrow">Controle de datas</div><h2>Prazos vinculados</h2></div><Link href="/deadlines" className="text-link" data-testid="link-process-deadline-list">Ver prazos <ArrowRight size={14} /></Link></div><RelatedRows items={p.deadlines ?? []} type="deadline" /></section></div><section className="panel"><div className="panel-head"><div><div className="eyebrow">Dados do caso</div><h2>Contexto processual</h2></div><FileText size={18} className="muted-icon" /></div><dl className="detail-list four-col"><div><dt>Tribunal</dt><dd>{p.court || '—'}</dd></div><div><dt>Vara / foro</dt><dd>{p.venue || '—'}</dd></div><div><dt>Jurisdição</dt><dd>{p.jurisdiction || '—'}</dd></div><div><dt>Assunto</dt><dd>{p.subject || '—'}</dd></div></dl></section></div>;
}

function TaskForm({ initial, onClose, onSaved }: { initial?: Task; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient(); const create = useCreateTask(); const update = useUpdateTask(); const clients = useListClients(); const processes = useListProcesses(); const [form, setForm] = useState<TaskInput>({ title: initial?.title ?? '', description: initial?.description ?? '', status: initial?.status ?? 'todo', priority: initial?.priority ?? 'normal', due_date: initial?.due_date ?? '', client_id: initial?.client_id ?? null, process_id: initial?.process_id ?? null }); const set = (key: keyof TaskInput, value: string) => setForm((old) => ({ ...old, [key]: key === 'client_id' || key === 'process_id' ? (value ? Number(value) : null) : key === 'due_date' ? (value || null) : value })); const submit = (e: FormEvent) => { e.preventDefault(); if (!form.title.trim()) return; const done = () => { invalidate(qc, [getListTasksQueryKey(), getGetDashboardSummaryQueryKey()]); onSaved(); }; initial ? update.mutate({ id: initial.id, data: form }, { onSuccess: done }) : create.mutate({ data: form }, { onSuccess: done }); }; const pending = create.isPending || update.isPending;
  return <Modal title={initial ? 'Editar tarefa' : 'Nova tarefa'} onClose={onClose}><form onSubmit={submit}><Field label="Título"><TextInput value={form.title} onChange={(v) => set('title', v)} placeholder="Ex.: Revisar contestação" required testId="input-task-title" /></Field><Field label="Descrição"><textarea className="form-control sj-input" rows={3} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder="O que precisa ser feito?" data-testid="input-task-description" /></Field><div className="form-grid two"><Field label="Status"><SelectInput value={form.status ?? 'todo'} onChange={(v) => set('status', v)} options={['todo', 'in_progress', 'waiting', 'done', 'cancelled'].map((v) => ({ value: v, label: statusLabel(v) }))} testId="select-task-status" /></Field><Field label="Prioridade"><SelectInput value={form.priority ?? 'normal'} onChange={(v) => set('priority', v)} options={['low', 'normal', 'high', 'urgent'].map((v) => ({ value: v, label: statusLabel(v) }))} testId="select-task-priority" /></Field><Field label="Vencimento"><TextInput value={form.due_date ?? ''} onChange={(v) => set('due_date', v)} type="date" testId="input-task-due-date" /></Field><Field label="Cliente"><SelectInput value={String(form.client_id ?? '')} onChange={(v) => set('client_id', v)} options={[{ value: '', label: 'Sem cliente' }, ...(clients.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]} testId="select-task-client" /></Field><Field label="Processo"><SelectInput value={String(form.process_id ?? '')} onChange={(v) => set('process_id', v)} options={[{ value: '', label: 'Sem processo' }, ...(processes.data ?? []).map((p) => ({ value: String(p.id), label: p.case_number }))]} testId="select-task-process" /></Field></div><div className="modal-actions"><button type="button" className="btn btn-link" onClick={onClose} data-testid="button-cancel-task">Cancelar</button><button className="btn btn-primary" disabled={pending} data-testid="button-save-task">{pending ? 'Salvando…' : 'Salvar tarefa'}</button></div></form></Modal>;
}

function Tasks() {
  const query = useListTasks(); const rows = query.data ?? []; const [modal, setModal] = useState<'new' | Task | null>(null); const qc = useQueryClient(); const update = useUpdateTask(); const remove = useDeleteTask(); const columns = [{ key: 'todo', label: 'A fazer' }, { key: 'in_progress', label: 'Em andamento' }, { key: 'waiting', label: 'Aguardando' }, { key: 'done', label: 'Concluído' }];
  const move = (task: Task, status: string) => update.mutate({ id: task.id, data: { title: task.title, description: task.description, status: status as TaskInput['status'], priority: task.priority, due_date: task.due_date, client_id: task.client_id, process_id: task.process_id } }, { onSuccess: () => invalidate(qc, [getListTasksQueryKey(), getGetDashboardSummaryQueryKey()]) });
  const del = (task: Task) => { if (window.confirm(`Excluir a tarefa "${task.title}"?`)) remove.mutate({ id: task.id }, { onSuccess: () => invalidate(qc, [getListTasksQueryKey(), getGetDashboardSummaryQueryKey()]) }); };
  return <div className="content-pad"><PageHeader eyebrow="Execução" title="Tarefas" detail="O trabalho do escritório, em movimento." action={<button className="btn btn-primary" onClick={() => setModal('new')} data-testid="button-new-task"><Plus size={16} /> Nova tarefa</button>} />{query.isLoading ? <LoadingRows /> : query.error ? <ErrorState onRetry={() => query.refetch()} /> : <div className="kanban">{columns.map((col) => <section className="kanban-col" key={col.key}><div className="kanban-head"><div><span className="kanban-dot dot-{col.key}" /><strong>{col.label}</strong></div><span className="count-badge">{rows.filter((t) => t.status === col.key).length}</span></div><div className="kanban-cards">{rows.filter((t) => t.status === col.key).map((task) => <article className="task-card" key={task.id} data-testid={`card-task-${task.id}`}><div className="task-card-top"><Badge value={task.priority} tone={task.priority === 'urgent' ? 'danger' : task.priority === 'high' ? 'warning' : 'default'} /><button className="icon-button tiny" onClick={() => setModal(task)} data-testid={`button-edit-task-${task.id}`}><MoreHorizontal size={15} /></button></div><strong>{task.title}</strong>{task.description && <p>{task.description}</p>}<div className="task-meta">{task.client_name && <span><UserRound size={12} /> {task.client_name}</span>}{task.due_date && <span className={new Date(task.due_date) < new Date() && task.status !== 'done' ? 'date-danger' : ''}><Clock3 size={12} /> {formatDate(task.due_date)}</span>}</div><div className="task-actions">{col.key !== 'todo' && <button onClick={() => move(task, columns[Math.max(0, columns.findIndex((c) => c.key === col.key) - 1)].key)} data-testid={`button-task-prev-${task.id}`}>Anterior</button>}{col.key !== 'done' && <button onClick={() => move(task, columns[Math.min(columns.length - 1, columns.findIndex((c) => c.key === col.key) + 1)].key)} data-testid={`button-task-next-${task.id}`}>Avançar</button>}<button className="task-delete" onClick={() => del(task)} data-testid={`button-delete-task-${task.id}`}><Trash2 size={13} /></button></div></article>)}{!rows.filter((t) => t.status === col.key).length && <div className="kanban-empty">Nenhuma tarefa</div>}</div></section>)}</div>}{modal && <TaskForm initial={modal === 'new' ? undefined : modal} onClose={() => setModal(null)} onSaved={() => setModal(null)} />}</div>;
}

function DeadlineForm({ initial, onClose, onSaved }: { initial?: Deadline; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient(); const create = useCreateDeadline(); const update = useUpdateDeadline(); const clients = useListClients(); const processes = useListProcesses(); const [form, setForm] = useState<DeadlineInput>({ description: initial?.description ?? '', due_date: initial?.due_date?.slice(0, 10) ?? '', status: initial?.status ?? 'pending', priority: initial?.priority ?? 'normal', client_id: initial?.client_id ?? null, process_id: initial?.process_id ?? null }); const set = (key: keyof DeadlineInput, value: string) => setForm((old) => ({ ...old, [key]: key === 'client_id' || key === 'process_id' ? (value ? Number(value) : null) : value })); const submit = (e: FormEvent) => { e.preventDefault(); if (!form.description || !form.due_date) return; const done = () => { invalidate(qc, [getListDeadlinesQueryKey(), getGetDashboardSummaryQueryKey()]); onSaved(); }; initial ? update.mutate({ id: initial.id, data: form }, { onSuccess: done }) : create.mutate({ data: form }, { onSuccess: done }); }; const pending = create.isPending || update.isPending;
  return <Modal title={initial ? 'Editar prazo' : 'Novo prazo'} onClose={onClose}><form onSubmit={submit}><Field label="Descrição do prazo"><TextInput value={form.description} onChange={(v) => set('description', v)} placeholder="Ex.: Manifestação sobre laudo pericial" required testId="input-deadline-description" /></Field><div className="form-grid two"><Field label="Data limite"><TextInput value={form.due_date} onChange={(v) => set('due_date', v)} type="date" required testId="input-deadline-date" /></Field><Field label="Prioridade"><SelectInput value={form.priority ?? 'normal'} onChange={(v) => set('priority', v)} options={['low', 'normal', 'high', 'urgent'].map((v) => ({ value: v, label: statusLabel(v) }))} testId="select-deadline-priority" /></Field><Field label="Status"><SelectInput value={form.status ?? 'pending'} onChange={(v) => set('status', v)} options={['pending', 'in_progress', 'done', 'overdue', 'cancelled'].map((v) => ({ value: v, label: statusLabel(v) }))} testId="select-deadline-status" /></Field><Field label="Cliente"><SelectInput value={String(form.client_id ?? '')} onChange={(v) => set('client_id', v)} options={[{ value: '', label: 'Sem cliente' }, ...(clients.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]} testId="select-deadline-client" /></Field><Field label="Processo"><SelectInput value={String(form.process_id ?? '')} onChange={(v) => set('process_id', v)} options={[{ value: '', label: 'Sem processo' }, ...(processes.data ?? []).map((p) => ({ value: String(p.id), label: p.case_number }))]} testId="select-deadline-process" /></Field></div><div className="modal-actions"><button type="button" className="btn btn-link" onClick={onClose} data-testid="button-cancel-deadline">Cancelar</button><button className="btn btn-primary" disabled={pending} data-testid="button-save-deadline">{pending ? 'Salvando…' : 'Salvar prazo'}</button></div></form></Modal>;
}

function Deadlines() {
  const [filter, setFilter] = useState(''); const query = useListDeadlines({ status: (filter || undefined) as 'pending' | undefined }); const rows = query.data ?? []; const [modal, setModal] = useState<'new' | Deadline | null>(null); const qc = useQueryClient(); const update = useUpdateDeadline(); const complete = (d: Deadline) => update.mutate({ id: d.id, data: { description: d.description, due_date: d.due_date, status: 'done', priority: d.priority, client_id: d.client_id, process_id: d.process_id } }, { onSuccess: () => invalidate(qc, [getListDeadlinesQueryKey(), getGetDashboardSummaryQueryKey()]) });
  return <div className="content-pad"><PageHeader eyebrow="Controle processual" title="Prazos" detail="Nenhuma obrigação importante deve depender da memória." action={<button className="btn btn-primary" onClick={() => setModal('new')} data-testid="button-new-deadline"><Plus size={16} /> Novo prazo</button>} /><div className="toolbar"><div className="filter-wrap"><Filter size={15} /><select value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="select-filter-deadlines"><option value="">Todos os prazos</option><option value="pending">Pendentes</option><option value="in_progress">Em andamento</option><option value="overdue">Atrasados</option><option value="done">Concluídos</option></select></div><span className="toolbar-note"><Clock3 size={14} /> {rows.filter((d) => d.status === 'overdue').length} atrasados precisam de atenção</span></div>{query.isLoading ? <LoadingRows /> : query.error ? <ErrorState onRetry={() => query.refetch()} /> : !rows.length ? <EmptyState title="Tudo em dia" detail="Nenhum prazo corresponde ao filtro escolhido." action={<button className="btn btn-primary btn-sm" onClick={() => setModal('new')} data-testid="button-empty-new-deadline">Adicionar prazo</button>} /> : <div className="deadline-table">{rows.map((d) => <div className={`deadline-item ${d.status === 'overdue' ? 'is-overdue' : ''}`} key={d.id} data-testid={`row-deadline-${d.id}`}><div className="deadline-check">{d.status === 'done' ? <Check size={16} /> : <button onClick={() => complete(d)} aria-label="Concluir prazo" data-testid={`button-complete-deadline-${d.id}`}><span /></button>}</div><div className="deadline-description"><strong>{d.description}</strong><span>{d.client_name || 'Sem cliente'} {d.process_number ? `· ${d.process_number}` : ''}</span></div><div className="deadline-date"><span>{d.status === 'overdue' ? 'Atrasado' : 'Vence em'}</span><strong>{formatDate(d.due_date)}</strong></div><Badge value={d.priority} tone={d.priority === 'urgent' ? 'danger' : d.priority === 'high' ? 'warning' : 'default'} /><button className="icon-button" onClick={() => setModal(d)} data-testid={`button-edit-deadline-${d.id}`}><Pencil size={15} /></button></div>)}</div>}{modal && <DeadlineForm initial={modal === 'new' ? undefined : modal} onClose={() => setModal(null)} onSaved={() => setModal(null)} />}</div>;
}

function AppointmentForm({ initial, onClose, onSaved }: { initial?: Appointment; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient(); const create = useCreateAppointment(); const update = useUpdateAppointment(); const clients = useListClients(); const processes = useListProcesses(); const [form, setForm] = useState<AppointmentInput>({ title: initial?.title ?? '', kind: initial?.kind ?? 'meeting', starts_at: initial?.starts_at?.slice(0, 16) ?? '', location: initial?.location ?? '', online_url: initial?.online_url ?? '', status: initial?.status ?? 'scheduled', client_id: initial?.client_id ?? null, process_id: initial?.process_id ?? null }); const set = (key: keyof AppointmentInput, value: string) => setForm((old) => ({ ...old, [key]: key === 'client_id' || key === 'process_id' ? (value ? Number(value) : null) : value })); const submit = (e: FormEvent) => { e.preventDefault(); if (!form.title || !form.starts_at) return; const done = () => { invalidate(qc, [getListAppointmentsQueryKey(), getGetDashboardSummaryQueryKey()]); onSaved(); }; initial ? update.mutate({ id: initial.id, data: form }, { onSuccess: done }) : create.mutate({ data: form }, { onSuccess: done }); }; const pending = create.isPending || update.isPending;
  return <Modal title={initial ? 'Editar compromisso' : 'Novo compromisso'} onClose={onClose}><form onSubmit={submit}><Field label="Título"><TextInput value={form.title} onChange={(v) => set('title', v)} placeholder="Ex.: Audiência de instrução" required testId="input-appointment-title" /></Field><div className="form-grid two"><Field label="Tipo"><SelectInput value={form.kind} onChange={(v) => set('kind', v)} options={['meeting', 'hearing', 'consultation', 'return', 'appointment', 'task', 'internal_event'].map((v) => ({ value: v, label: statusLabel(v) }))} testId="select-appointment-kind" /></Field><Field label="Quando"><TextInput value={form.starts_at} onChange={(v) => set('starts_at', v)} type="datetime-local" required testId="input-appointment-starts" /></Field><Field label="Local"><TextInput value={form.location ?? ''} onChange={(v) => set('location', v)} placeholder="Fórum João Mendes" testId="input-appointment-location" /></Field><Field label="Link online"><TextInput value={form.online_url ?? ''} onChange={(v) => set('online_url', v)} placeholder="https://" testId="input-appointment-url" /></Field><Field label="Cliente"><SelectInput value={String(form.client_id ?? '')} onChange={(v) => set('client_id', v)} options={[{ value: '', label: 'Sem cliente' }, ...(clients.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]} testId="select-appointment-client" /></Field><Field label="Processo"><SelectInput value={String(form.process_id ?? '')} onChange={(v) => set('process_id', v)} options={[{ value: '', label: 'Sem processo' }, ...(processes.data ?? []).map((p) => ({ value: String(p.id), label: p.case_number }))]} testId="select-appointment-process" /></Field></div><div className="modal-actions"><button type="button" className="btn btn-link" onClick={onClose} data-testid="button-cancel-appointment">Cancelar</button><button className="btn btn-primary" disabled={pending} data-testid="button-save-appointment">{pending ? 'Salvando…' : 'Salvar compromisso'}</button></div></form></Modal>;
}

function Agenda() {
  const query = useListAppointments(); const rows = query.data ?? []; const [modal, setModal] = useState<'new' | Appointment | null>(null); const qc = useQueryClient(); const remove = useDeleteAppointment(); const del = (a: Appointment) => { if (window.confirm(`Excluir "${a.title}"?`)) remove.mutate({ id: a.id }, { onSuccess: () => invalidate(qc, [getListAppointmentsQueryKey(), getGetDashboardSummaryQueryKey()]) }); }; const grouped = useMemo(() => rows.reduce<Record<string, Appointment[]>>((acc, item) => { const key = new Date(item.starts_at).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }); (acc[key] ||= []).push(item); return acc; }, {}), [rows]);
  return <div className="content-pad"><PageHeader eyebrow="Ritmo do escritório" title="Agenda" detail="Reuniões, audiências e compromissos no mesmo lugar." action={<button className="btn btn-primary" onClick={() => setModal('new')} data-testid="button-new-appointment"><Plus size={16} /> Novo compromisso</button>} /><div className="agenda-layout"><section className="calendar-card"><div className="calendar-top"><button className="icon-button" data-testid="button-calendar-prev"><ChevronDown size={17} className="rotate-90" /></button><strong>Junho 2025</strong><button className="icon-button" data-testid="button-calendar-next"><ChevronDown size={17} className="-rotate-90" /></button></div><div className="calendar-week">{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <span key={`${d}-${i}`}>{d}</span>)}{Array.from({ length: 30 }, (_, i) => <button className={`calendar-day ${i + 1 === 18 ? 'today' : ''}`} key={i} data-testid={`calendar-day-${i + 1}`}>{i + 1}</button>)}</div><div className="calendar-legend"><span><i className="legend-dot gold" />Audiência</span><span><i className="legend-dot navy" />Reunião</span></div></section><section className="agenda-list">{query.isLoading ? <LoadingRows count={4} /> : query.error ? <ErrorState onRetry={() => query.refetch()} /> : !rows.length ? <EmptyState title="Agenda vazia" detail="Adicione o primeiro compromisso do escritório." action={<button className="btn btn-primary btn-sm" onClick={() => setModal('new')} data-testid="button-empty-new-appointment">Adicionar</button>} /> : Object.entries(grouped).map(([day, items]) => <div className="agenda-day" key={day}><div className="agenda-day-label">{day}</div>{items.map((a) => <article className="agenda-item" key={a.id} data-testid={`row-appointment-${a.id}`}><div className={`agenda-time ${a.kind === 'hearing' ? 'hearing' : ''}`}>{new Date(a.starts_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div><div className="agenda-item-main"><strong>{a.title}</strong><span>{statusLabel(a.kind)} {a.location ? `· ${a.location}` : ''}</span>{a.client_name && <small>{a.client_name}{a.process_number ? ` · ${a.process_number}` : ''}</small>}</div><div className="row-actions"><button className="icon-button" onClick={() => setModal(a)} data-testid={`button-edit-appointment-${a.id}`}><Pencil size={15} /></button><button className="icon-button danger-icon" onClick={() => del(a)} data-testid={`button-delete-appointment-${a.id}`}><Trash2 size={15} /></button></div></article>)}</div>)}</section></div>{modal && <AppointmentForm initial={modal === 'new' ? undefined : modal} onClose={() => setModal(null)} onSaved={() => setModal(null)} />}</div>;
}

function PrivateRoutes() {
  return <ErrorBoundary resetKey={useLocation()[0]}><Switch><Route path="/" component={Dashboard} /><Route path="/clients" component={Clients} /><Route path="/clients/:id" component={ClientDetailPage} /><Route path="/processes" component={Processes} /><Route path="/processes/:id" component={ProcessDetailPage} /><Route path="/deadlines" component={Deadlines} /><Route path="/tasks" component={Tasks} /><Route path="/agenda" component={Agenda} /><Route component={NotFound} /></Switch></ErrorBoundary>;
}

function Router() {
  return <AuthGate />;
}

function App() {
  return <QueryClientProvider client={queryClient}><Router /></QueryClientProvider>;
}

export default App;