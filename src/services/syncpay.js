/**
 * Serviço de integração com a API SyncPay (Pix).
 *
 * Referência: https://syncpay.apidog.io/
 *
 * Autenticação: OAuth2 via client_id + client_secret → Bearer Token
 * Endpoints: /api/partner/v1/*
 */

const axios = require('axios');
const env = require('../config/env');

// ─── Estado do token ─────────────────────────────────────────────────
let cachedToken = null;
let tokenExpiresAt = 0;

/**
 * Retorna o client HTTP configurado com o Bearer Token.
 * Renova o token automaticamente quando expira.
 */
async function getHttpClient() {
  if (!cachedToken || Date.now() >= tokenExpiresAt) {
    await refreshToken();
  }
  return axios.create({
    baseURL: env.syncpay.baseUrl,
    headers: {
      Authorization: `Bearer ${cachedToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    timeout: 15000,
  });
}

/**
 * Gera novo Bearer Token via OAuth2.
 * POST /api/partner/v1/auth-token
 */
async function refreshToken() {
  const { clientId, clientSecret } = env.syncpay;
  if (!clientId || !clientSecret) {
    throw new Error('SyncPay client_id e client_secret são obrigatórios');
  }

  const response = await axios.post(
    `${env.syncpay.baseUrl}/api/partner/v1/auth-token`,
    { client_id: clientId, client_secret: clientSecret },
    {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      timeout: 10000,
    },
  );

  const { access_token, expires_in } = response.data;
  cachedToken = access_token;
  // Renovar 5 minutos antes de expirar
  tokenExpiresAt = Date.now() + (expires_in - 300) * 1000;

  console.log('[SyncPay] Token renovado com sucesso');
  return cachedToken;
}

// ═══════════════════════════════════════════════════════════════════════
//  CASH-IN (Criar cobrança Pix)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Cria uma cobrança Pix via SyncPay (Cash-In).
 *
 * POST /api/partner/v1/cash-in
 *
 * @param {object} params
 * @param {number} params.amount        - Valor em BRL
 * @param {string} [params.description] - Descrição da transação
 * @param {string} [params.webhookUrl]  - URL para receber webhooks
 * @param {object} params.client        - Dados do cliente pagador
 * @param {string} params.client.name   - Nome completo
 * @param {string} params.client.cpf    - CPF (11 dígitos)
 * @param {string} params.client.email  - Email
 * @param {string} params.client.phone  - Telefone (10-11 dígitos)
 * @param {Array}  [params.split]       - Split de pagamentos
 * @returns {Promise<{pix_code: string, identifier: string}>}
 */
async function createCashIn({ amount, description, webhookUrl, client, split }) {
  const http = await getHttpClient();

  const body = {
    amount: parseFloat(amount),
    client: {
      name: client.name,
      cpf: client.cpf,
      email: client.email,
      phone: client.phone,
    },
  };

  if (description) body.description = description;
  if (webhookUrl) body.webhook_url = webhookUrl;
  if (split && split.length > 0) body.split = split;

  const response = await http.post('/api/partner/v1/cash-in', body);
  return response.data; // { message, pix_code, identifier }
}

// ═══════════════════════════════════════════════════════════════════════
//  CASH-OUT (Enviar Pix / transferência)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Envia um Pix (Cash-Out) via SyncPay.
 *
 * POST /api/partner/v1/cash-out
 *
 * @param {object} params
 * @param {number} params.amount       - Valor em BRL
 * @param {string} [params.description]- Descrição
 * @param {string} params.pixKeyType   - Tipo: CPF | CNPJ | EMAIL | PHONE | EVP
 * @param {string} params.pixKey       - Chave Pix do destinatário
 * @param {object} params.document     - Documento do titular da chave
 * @param {string} params.document.type  - cpf | cnpj
 * @param {string} params.document.number - Número do documento
 * @returns {Promise<{reference_id: string}>}
 */
async function createCashOut({ amount, description, pixKeyType, pixKey, document }) {
  const http = await getHttpClient();

  const body = {
    amount: parseFloat(amount),
    pix_key_type: pixKeyType.toUpperCase(),
    pix_key: pixKey,
    document: {
      type: document.type,
      number: document.number,
    },
  };

  if (description) body.description = description;

  const response = await http.post('/api/partner/v1/cash-out', body);
  return response.data; // { message, reference_id }
}

// ═══════════════════════════════════════════════════════════════════════
//  CONSULTA DE TRANSAÇÃO
// ═══════════════════════════════════════════════════════════════════════

/**
 * Consulta o status de uma transação pelo identifier.
 *
 * GET /api/partner/v1/transaction/{identifier}
 *
 * @param {string} identifier - UUID retornado no cash-in ou cash-out
 * @returns {Promise<object>} - { reference_id, currency, amount, transaction_date, status, description, pix_code }
 */
async function getTransaction(identifier) {
  const http = await getHttpClient();
  const response = await http.get(`/api/partner/v1/transaction/${identifier}`);
  return response.data.data;
}

// ═══════════════════════════════════════════════════════════════════════
//  SALDO
// ═══════════════════════════════════════════════════════════════════════

/**
 * Retorna o saldo da conta SyncPay.
 *
 * GET /api/partner/v1/balance
 *
 * @returns {Promise<{balance: string}>}
 */
async function getBalance() {
  const http = await getHttpClient();
  const response = await http.get('/api/partner/v1/balance');
  return response.data; // { balance }
}

// ═══════════════════════════════════════════════════════════════════════
//  WEBHOOKS
// ═══════════════════════════════════════════════════════════════════════

/**
 * Cria um webhook na SyncPay.
 *
 * POST /api/partner/v1/webhooks
 *
 * @param {object} params
 * @param {string} params.title   - Título do webhook
 * @param {string} params.url     - URL de callback
 * @param {string} params.event   - cashin | cashout | infraction
 * @param {boolean} params.triggerAllProducts - Dispara para todos os produtos
 * @returns {Promise<object>}
 */
async function createWebhook({ title, url, event, triggerAllProducts = true }) {
  const http = await getHttpClient();

  const response = await http.post('/api/partner/v1/webhooks', {
    title,
    url,
    event,
    trigger_all_products: triggerAllProducts,
  });

  return response.data; // { id, title, url, event, token, created_at }
}

/**
 * Lista todos os webhooks configurados.
 *
 * GET /api/partner/v1/webhooks
 *
 * @param {object} [params]
 * @param {string} [params.search]  - Busca por título
 * @param {number} [params.perPage] - Registros por página
 * @returns {Promise<object>}
 */
async function listWebhooks({ search, perPage } = {}) {
  const http = await getHttpClient();

  const params = {};
  if (search) params.search = search;
  if (perPage) params.per_page = String(perPage);

  const response = await http.get('/api/partner/v1/webhooks', { params });
  return response.data; // { data: [...], meta: {...} }
}

// ═══════════════════════════════════════════════════════════════════════
//  UTILITÁRIOS
// ═══════════════════════════════════════════════════════════════════════

/**
 * Valida se as credenciais SyncPay estão configuradas.
 * @returns {boolean}
 */
function isConfigured() {
  return !!(env.syncpay.clientId && env.syncpay.clientSecret);
}

/**
 * Mapeia status do SyncPay para status interno do NKPay.
 *
 * SyncPay: pending | completed | failed | refunded | med
 * NKPay:  PENDING | PAID | ERROR | CANCELLED
 */
function mapStatus(syncpayStatus) {
  const map = {
    pending: 'PENDING',
    completed: 'PAID',
    failed: 'ERROR',
    refunded: 'CANCELLED',
    med: 'PENDING',
  };
  return map[syncpayStatus] || syncpayStatus;
}

module.exports = {
  refreshToken,
  createCashIn,
  createCashOut,
  getTransaction,
  getBalance,
  createWebhook,
  listWebhooks,
  isConfigured,
  mapStatus,
};
