// Camada de dados: Supabase (cada conta vê só os próprios lançamentos) ou, se não estiver
// configurado, armazenamento local do aparelho (somente para testar).

const TABLES = {
  expenses: 'expenses', installments: 'installments', fixedBills: 'fixed_bills', cards: 'cards', incomes: 'incomes',
};

export const DEFAULT_CARDS = [
  { key: 'sicredi', name: 'Sicredi', position: 1 },
  { key: 'amazon', name: 'Amazon', position: 2 },
  { key: 'bb', name: 'Banco do Brasil', position: 3 },
  { key: 'pix', name: 'Pix/dinheiro', position: 4 },
];

const FIELDS = {
  expenses: ['description', 'amountCents', 'date', 'month', 'category', 'card'],
  installments: ['description', 'totalCents', 'installmentCents', 'totalInstallments', 'firstMonth',
    'category', 'card', 'settled', 'settledMonth'],
  fixedBills: ['description', 'amountCents', 'category', 'card', 'dueDay', 'startMonth',
    'endedMonth', 'active', 'paidMonths'],
  cards: ['key', 'name', 'archived', 'position'],
  incomes: ['month', 'amountCents', 'recurring'],
};

const toSnake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const toCamel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

function pick(kind, obj) {
  const out = {};
  for (const f of FIELDS[kind]) if (obj[f] !== undefined) out[f] = obj[f];
  return out;
}
const rowToItem = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [toCamel(k), v]));
const itemToRow = (kind, item) => Object.fromEntries(Object.entries(pick(kind, item)).map(([k, v]) => [toSnake(k), v]));

const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

const LOCAL_KEY = 'controle-gastos:dados';

export class Store {
  constructor(config) {
    this.data = { expenses: [], installments: [], fixedBills: [], cards: [], incomes: [] };
    this.listeners = new Set();
    const ok = config && config.supabaseUrl && config.supabaseAnonKey && window.supabase;
    this.mode = ok ? 'supabase' : 'local';
    if (ok) {
      this.sb = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'controle-gastos-auth' },
      });
    }
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.data); }

  // ---------- Autenticação ----------

  async getUser() {
    if (this.mode === 'local') return { email: 'local' };
    const { data } = await this.sb.auth.getSession();
    return data.session ? data.session.user : null;
  }

  async signIn(email, password) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message);
  }

  /** Primeiro acesso: cria a conta já liberada para uso. */
  async signUp(email, password, name) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { data: { name } } });
    if (error) {
      if (/already registered|already exists/i.test(error.message)) throw new Error('Este e-mail já tem conta. Use "Entrar".');
      if (/signups? not allowed|disabled/i.test(error.message)) throw new Error('Cadastro fechado no momento.');
      if (/at least|weak|password/i.test(error.message)) throw new Error('Senha fraca: use pelo menos 8 caracteres.');
      throw new Error(error.message);
    }
    if (!data.session) throw new Error('Conta criada, mas falta confirmar o e-mail. Abra o link recebido e depois toque em "Entrar".');
  }

  async signInWithGoogle() {
    const redirectTo = location.origin + location.pathname;
    const { error } = await this.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw new Error(/provider is not enabled|Unsupported provider/i.test(error.message)
      ? 'Login com Google ainda não foi ativado.' : error.message);
  }

  /** Perfil da conta logada: { userId, email, name, role, status }. */
  async getMyProfile() {
    if (this.mode === 'local') return { userId: 'local', email: '', name: 'Você', role: 'user', status: 'ativo' };
    const { data: { user } } = await this.sb.auth.getUser();
    if (!user) return null;
    const { data, error } = await this.sb.from('profiles').select('*').eq('user_id', user.id).maybeSingle();
    if (error) throw new Error(friendlyError(error));
    return data ? rowToItem(data) : null;
  }

  /** Grava nome, CPF e telefone da própria conta (validados também no banco). */
  async completeProfile(name, cpf, phone) {
    if (this.mode === 'local') return;
    const { error } = await this.sb.rpc('complete_profile', { p_name: name, p_cpf: cpf, p_phone: phone });
    if (error) throw new Error(friendlyError(error));
  }

  /** Só para o admin: todas as pessoas cadastradas. */
  async listProfiles() {
    const { data, error } = await this.sb.from('profiles').select('*').order('created_at');
    if (error) throw new Error(friendlyError(error));
    return data.map(rowToItem);
  }

  async setProfileStatus(userId, status) {
    const { error } = await this.sb.from('profiles').update({ status }).eq('user_id', userId);
    if (error) throw new Error(friendlyError(error));
  }

  async signOut() {
    if (this.channel) await this.sb.removeChannel(this.channel);
    if (this.mode === 'supabase') await this.sb.auth.signOut();
  }

  // ---------- Leitura ----------

  async load() {
    if (this.mode === 'local') {
      try {
        const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
        if (saved) this.data = { expenses: [], installments: [], fixedBills: [], cards: [], incomes: [], ...saved };
      } catch { /* dados locais corrompidos: começa vazio */ }
      if (!this.data.cards.length) {
        this.data.cards = DEFAULT_CARDS.map((c) => ({ ...c, id: uuid(), archived: false }));
        this.saveLocal();
      }
      this.emit();
      return;
    }
    const results = await Promise.all(Object.entries(TABLES).map(async ([kind, table]) => {
      const { data, error } = await this.sb.from(table).select('*').order('created_at');
      if (error) throw new Error(friendlyError(error));
      return [kind, data.map(rowToItem)];
    }));
    this.data = Object.fromEntries(results);
    this.emit();
  }

  /** Atualiza a tela quando o outro celular mudar algo. */
  subscribe() {
    if (this.mode === 'local') return;
    let timer = null;
    const reload = () => { clearTimeout(timer); timer = setTimeout(() => this.load().catch(() => {}), 300); };
    this.channel = this.sb.channel('lancamentos');
    for (const table of Object.values(TABLES)) {
      this.channel.on('postgres_changes', { event: '*', schema: 'public', table }, reload);
    }
    this.channel.subscribe();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
    window.addEventListener('online', reload);
  }

  // ---------- Escrita ----------

  saveLocal() { localStorage.setItem(LOCAL_KEY, JSON.stringify(this.data)); }

  async insert(kind, item) {
    const clean = pick(kind, item);
    if (this.mode === 'local') {
      const saved = { ...clean, id: uuid(), createdAt: new Date().toISOString() };
      this.data[kind] = [...this.data[kind], saved];
      this.saveLocal();
      this.emit();
      return saved;
    }
    const { data, error } = await this.sb.from(TABLES[kind]).insert(itemToRow(kind, clean)).select().single();
    if (error) throw new Error(friendlyError(error));
    const saved = rowToItem(data);
    this.data[kind] = [...this.data[kind], saved];
    this.emit();
    return saved;
  }

  async update(kind, id, patch) {
    const clean = pick(kind, patch);
    if (this.mode === 'supabase') {
      const { error } = await this.sb.from(TABLES[kind]).update(itemToRow(kind, clean)).eq('id', id);
      if (error) throw new Error(friendlyError(error));
    }
    this.data[kind] = this.data[kind].map((x) => (x.id === id ? { ...x, ...clean } : x));
    if (this.mode === 'local') this.saveLocal();
    this.emit();
  }

  async remove(kind, id) {
    if (this.mode === 'supabase') {
      const { error } = await this.sb.from(TABLES[kind]).delete().eq('id', id);
      if (error) throw new Error(friendlyError(error));
    }
    this.data[kind] = this.data[kind].filter((x) => x.id !== id);
    if (this.mode === 'local') this.saveLocal();
    this.emit();
  }

  // ---------- Backup ----------

  exportJson() {
    return JSON.stringify({ app: 'controle-gastos', version: 1, exportedAt: new Date().toISOString(), ...this.data }, null, 2);
  }

  async importJson(text) {
    const parsed = JSON.parse(text);
    let count = 0;
    for (const kind of ['expenses', 'installments', 'fixedBills']) {
      for (const item of parsed[kind] || []) { await this.insert(kind, item); count++; }
    }
    return count;
  }
}

function friendlyError(error) {
  const msg = error.message || String(error);
  if (/row-level security|permission denied/i.test(msg)) {
    return 'Sem permissão. Sua conta pode estar bloqueada.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Sem conexão com a internet.';
  return msg;
}
