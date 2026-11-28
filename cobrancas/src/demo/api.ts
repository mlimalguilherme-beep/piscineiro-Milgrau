// Versão de demonstração da API: roda inteira no navegador, com dados de
// exemplo, usando a mesma lógica de cobrança do servidor de verdade.
import QRCode from "qrcode";
import { Charge, Client, DEFAULT_SETTINGS, Settings, StatusInfo } from "../../shared/types.ts";
import { addDays, isValidCpfCnpj, normalizePhone, todayISO, whatsappLink } from "../../shared/format.ts";
import { newId } from "../../shared/ids.ts";
import type { Data } from "../../server/db.ts";
import {
  buildMessage,
  computeQueue,
  generateMonthlyCharges,
  markPaid,
  recordReminder,
  stageForManualSend,
} from "../../server/billing.ts";

const STORAGE_KEY = "cobrancas-demo-v1";

interface DemoState {
  data: Data;
  wa: { state: StatusInfo["whatsapp"]["state"]; phone?: string };
  sentToday: number;
}

function payUrl(chargeId: string) {
  return `https://pagamento.example.com/${chargeId}`;
}

function seed(): DemoState {
  const today = todayISO();
  const now = Date.now();
  const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
  const day = (offset: number) => Number(addDays(today, offset).slice(8, 10));
  const client = (id: string, name: string, phone: string, cpfCnpj: string, cents: number, dueDay: number, description = "Manutenção de piscina"): Client => ({
    id, name, phone, cpfCnpj, monthlyAmountCents: cents, dueDay, description, notes: "", active: true,
    billingStartDate: addDays(today, -60), createdAt: ago(24 * 60),
  });
  const clients = [
    client("cli_carlos", "Carlos Eduardo Santos", "5519998123456", "12345678909", 28000, day(-1)),
    client("cli_marina", "Marina Antunes Silva", "5519997654321", "98765432100", 22000, day(3)),
    client("cli_roberto", "Roberto Oliveira", "5519996543210", "32165498791", 35000, day(-6)),
    client("cli_fernanda", "Fernanda Lima", "5519995432109", "45612378955", 25000, day(-3)),
    client("cli_condominio", "Condomínio Jardim das Palmeiras", "5519934567890", "12345678000195", 90000, day(12), "Manutenção das piscinas do condomínio"),
  ];
  const charge = (id: string, clientId: string, cents: number, dueOffset: number, extra: Partial<Charge> = {}): Charge => {
    const dueDate = addDays(today, dueOffset);
    return {
      id, clientId, reference: dueDate.slice(0, 7), description: "Manutenção de piscina", amountCents: cents, dueDate,
      status: "pending", gatewayId: `demo_${id}`, paymentUrl: payUrl(id), reminders: {}, createdAt: ago(24 * 10), ...extra,
    };
  };
  const charges = [
    charge("cob_carlos", "cli_carlos", 28000, -1, { reminders: { antes: { at: ago(24 * 4), via: "robo" }, vencimento: { at: ago(25), via: "robo" } } }),
    charge("cob_marina", "cli_marina", 22000, 3),
    charge("cob_roberto", "cli_roberto", 35000, -6, {
      reminders: { antes: { at: ago(24 * 9), via: "robo" }, vencimento: { at: ago(24 * 6), via: "robo" }, "atraso-1": { at: ago(24 * 5), via: "robo" } },
    }),
    charge("cob_fernanda", "cli_fernanda", 25000, -3, { status: "paid", paidAt: ago(50), paidVia: "gateway", reminders: { antes: { at: ago(24 * 6), via: "robo" } } }),
  ];
  const settings: Settings = structuredClone(DEFAULT_SETTINGS);
  settings.robot.enabled = true;
  const log = (h: number, chargeId: string, clientName: string, stageLabel: string, ok = true, error?: string) => ({
    at: ago(h), chargeId, clientName, stageLabel, via: "robo" as const, ok, ...(error ? { error } : {}),
  });
  return {
    data: {
      clients, charges, settings, meta: { lastJobRunAt: ago(0.3), lastJobSummary: "0 mensalidade(s) gerada(s), 0 link(s) de pagamento criado(s), 0 pagamento(s) confirmado(s)" },
      sendLog: [
        log(25, "cob_carlos", "Carlos Eduardo Santos", "No dia do vencimento"),
        log(24 * 4, "cob_carlos", "Carlos Eduardo Santos", "Lembrete antes do vencimento"),
        log(24 * 5, "cob_roberto", "Roberto Oliveira", "1 dia de atraso"),
        log(24 * 6, "cob_roberto", "Roberto Oliveira", "No dia do vencimento"),
        log(24 * 6 + 2, "cob_fernanda", "Fernanda Lima", "Lembrete antes do vencimento"),
        log(24 * 9, "cob_roberto", "Roberto Oliveira", "Lembrete antes do vencimento"),
      ],
    },
    wa: { state: "desconectado" },
    sentToday: 0,
  };
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch {
    // sem armazenamento: começa do exemplo
  }
  return seed();
}

let state = load();
let qrDataUrl: string | undefined;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignora: a demonstração funciona sem salvar
  }
}

export function resetDemo() {
  state = seed();
  save();
}

// Robô simulado: envia uma mensagem da fila a cada poucos segundos.
setInterval(() => {
  const robot = state.data.settings.robot;
  if (!robot.enabled || state.wa.state !== "conectado" || state.sentToday >= robot.dailyLimit) return;
  const item = computeQueue(state.data, todayISO()).find((i) => !i.missingPaymentLink);
  if (!item) return;
  recordReminder(state.data, item.chargeId, item.stageKey, "robo");
  state.sentToday++;
  save();
}, 6000);

// --- mesma interface do src/api.ts ------------------------------------------

export function getToken(): string | null {
  return "demo";
}
export function setToken(): void {}
export function setUnauthorizedHandler(): void {}

class DemoError extends Error {}
const fail = (msg: string): never => {
  throw new DemoError(msg);
};

function clientFromBody(body: Record<string, unknown>) {
  const name = String(body.name ?? "").trim() || fail("Informe o nome do cliente.");
  const phone = normalizePhone(String(body.phone ?? "")) ?? fail("Telefone inválido. Use DDD + número, ex.: (19) 99999-8888.");
  const cpfCnpj = String(body.cpfCnpj ?? "").replace(/\D/g, "");
  if (!isValidCpfCnpj(cpfCnpj)) fail("CPF ou CNPJ inválido.");
  const monthlyAmountCents = Number(body.monthlyAmountCents);
  if (!Number.isInteger(monthlyAmountCents) || monthlyAmountCents < 500) fail("Informe um valor mensal de pelo menos R$ 5,00.");
  const dueDay = Number(body.dueDay);
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) fail("Dia de vencimento deve ser de 1 a 31.");
  return {
    name, phone, cpfCnpj, monthlyAmountCents, dueDay,
    description: String(body.description ?? "").trim() || "Manutenção de piscina",
    notes: String(body.notes ?? "").trim(),
    active: body.active !== false,
    billingStartDate: String(body.billingStartDate ?? todayISO()),
  };
}

function linkPending() {
  for (const c of state.data.charges) {
    if (c.status === "pending" && !c.paymentUrl) {
      c.gatewayId = `demo_${c.id}`;
      c.paymentUrl = payUrl(c.id);
    }
  }
}

function status(): StatusInfo {
  const robot = state.data.settings.robot;
  const pending = computeQueue(state.data, todayISO()).length;
  let nextInfo: string;
  if (!robot.enabled) nextInfo = "Robô desligado.";
  else if (state.wa.state !== "conectado") nextInfo = "Aguardando o WhatsApp ser conectado. Clique em Conectar no quadro do WhatsApp.";
  else if (pending === 0) nextInfo = "Nenhuma mensagem pendente hoje.";
  else nextInfo = `${pending} mensagem(ns) na fila. O robô envia uma a cada poucos segundos (na versão real, de ${robot.minDelaySeconds} a ${robot.maxDelaySeconds} s, das ${robot.startHour}h às ${robot.endHour}h).`;
  return {
    gatewayMode: "simulado",
    webhookConfigured: false,
    whatsapp: { state: state.wa.state, phone: state.wa.phone, qrDataUrl: state.wa.state === "aguardando-qr" ? qrDataUrl : undefined },
    robot: { enabled: robot.enabled, sentToday: state.sentToday, dailyLimit: robot.dailyLimit, inWindow: true, nextInfo },
    lastJobRunAt: state.data.meta.lastJobRunAt,
    lastJobSummary: state.data.meta.lastJobSummary,
    today: todayISO(),
  };
}

async function route(method: string, path: string, body: Record<string, unknown>): Promise<unknown> {
  const d = state.data;
  const today = todayISO();
  const m = (re: RegExp) => re.exec(path);
  const charge = (id: string) => d.charges.find((c) => c.id === id) ?? fail("Cobrança não encontrada.");
  const clientOf = (c: Charge) => d.clients.find((x) => x.id === c.clientId) ?? fail("Cliente não encontrado.");
  let r: RegExpExecArray | null;

  if (path === "/login") return { token: "demo" };
  if (path === "/status") return status();
  if (path === "/whatsapp/connect") {
    qrDataUrl = await QRCode.toDataURL("Demonstracao do Robo de Cobranca - este QR Code nao conecta nada", { margin: 1, width: 300 });
    state.wa = { state: "aguardando-qr" };
    setTimeout(() => {
      if (state.wa.state !== "aguardando-qr") return;
      state.wa = { state: "conectado", phone: "5519900001111" };
      save();
    }, 7000);
    save();
    return status();
  }
  if (path === "/whatsapp/logout") {
    state.wa = { state: "desconectado" };
    save();
    return status();
  }
  if (path === "/log") return d.sendLog.slice(0, 100);
  if (path === "/queue") return computeQueue(d, today);
  if (path === "/jobs/run") {
    const created = generateMonthlyCharges(d, today).length;
    linkPending();
    d.meta.lastJobRunAt = new Date().toISOString();
    d.meta.lastJobSummary = `${created} mensalidade(s) gerada(s), ${created} link(s) de pagamento criado(s), 0 pagamento(s) confirmado(s)`;
    return { summary: d.meta.lastJobSummary };
  }
  if (path === "/settings") {
    if (method === "PUT") {
      const s = body as unknown as Settings;
      if (s.robot.endHour <= s.robot.startHour) fail("A hora final deve ser depois da inicial.");
      if (s.robot.maxDelaySeconds < s.robot.minDelaySeconds) fail("O intervalo máximo deve ser maior que o mínimo.");
      if (s.stages.some((st) => !st.template.trim())) fail("Uma das mensagens da régua está vazia.");
      d.settings = { ...s, stages: [...s.stages].sort((a, b) => a.offsetDays - b.offsetDays) };
    }
    return d.settings;
  }
  if (path === "/clients") {
    if (method === "POST") {
      const c: Client = { id: newId("cli"), createdAt: new Date().toISOString(), ...clientFromBody(body) };
      d.clients.push(c);
      generateMonthlyCharges(d, today);
      linkPending();
      return c;
    }
    return d.clients;
  }
  if ((r = m(/^\/clients\/([^/]+)$/))) {
    const c = d.clients.find((x) => x.id === r![1]) ?? fail("Cliente não encontrado.");
    if (method === "DELETE") {
      if (d.charges.some((x) => x.clientId === c.id)) fail("Este cliente já tem cobranças. Desative-o em vez de excluir.");
      d.clients = d.clients.filter((x) => x.id !== c.id);
      return { ok: true };
    }
    Object.assign(c, clientFromBody(body));
    generateMonthlyCharges(d, today);
    linkPending();
    return c;
  }
  if (path === "/charges") {
    if (method === "POST") {
      const client = d.clients.find((x) => x.id === body.clientId) ?? fail("Cliente não encontrado.");
      const amountCents = Number(body.amountCents);
      if (!Number.isInteger(amountCents) || amountCents < 500) fail("Valor mínimo: R$ 5,00.");
      const dueDate = String(body.dueDate ?? "");
      if (dueDate < today) fail("Informe um vencimento de hoje em diante.");
      const c: Charge = {
        id: newId("cob"), clientId: client.id, reference: `avulsa-${Date.now()}`,
        description: String(body.description ?? "").trim() || "Serviço avulso",
        amountCents, dueDate, status: "pending", reminders: {}, createdAt: new Date().toISOString(),
      };
      d.charges.push(c);
      linkPending();
      return c;
    }
    return [...d.charges].sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }
  if ((r = m(/^\/charges\/([^/]+)\/(paid|cancel|retry-gateway|message|send-now)$/))) {
    const c = charge(r[1]);
    const action = r[2];
    if (action === "retry-gateway") {
      linkPending();
      return c;
    }
    if (action === "paid") {
      if (c.status !== "pending") fail("Só cobranças pendentes podem ser marcadas como pagas.");
      markPaid(c, "manual");
      return c;
    }
    if (action === "cancel") {
      if (c.status !== "pending") fail("Só cobranças pendentes podem ser canceladas.");
      c.status = "canceled";
      return c;
    }
    const client = clientOf(c);
    const stage = stageForManualSend(c, d.settings, today);
    const message = buildMessage(stage.template, c, client, d.settings, today);
    if (action === "message") return { stageKey: stage.key, message, whatsappUrl: whatsappLink(client.phone, message) };
    if (state.wa.state !== "conectado") fail("WhatsApp não está conectado");
    recordReminder(d, c.id, stage.key, "manual");
    return { ok: true };
  }
  if ((r = m(/^\/charges\/([^/]+)\/reminders\/([^/]+)$/))) {
    charge(r[1]);
    if (!recordReminder(d, r[1], r[2], body.skipped ? "pulado" : "manual")) fail("Etapa da régua não encontrada.");
    return { ok: true };
  }
  return fail("Função não disponível na demonstração.");
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  await new Promise((r) => setTimeout(r, 120));
  const result = await route(method, path, (body ?? {}) as Record<string, unknown>);
  save();
  return structuredClone(result) as T;
}
