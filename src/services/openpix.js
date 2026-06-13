/**
 * Serviço de integração com a API OpenPix.
 *
 * Referência: https://developers.openpix.com.br/en/api
 * Sandbox: https://api.woovi-sandbox.com/
 * Produção: https://api.openpix.com.br/
 */

const axios = require('axios');
const env = require('../config/env');

function getClient() {
  const baseURL = env.openpix.sandbox
    ? 'https://api.woovi-sandbox.com'
    : 'https://api.openpix.com.br';

  return axios.create({
    baseURL,
    headers: {
      Authorization: env.openpix.appId,
      'Content-Type': 'application/json',
    },
    timeout: 15000,
  });
}

// ─── Criar cobrança ─────────────────────────────────────────────────

/**
 * Cria uma cobrança Pix via OpenPix.
 *
 * @param {object} params
 * @param {string} params.correlationID  - ID interno da transação
 * @param {number} params.value          - Valor em centavos
 * @param {object} [params.customer]     - Dados do cliente
 * @param {string} [params.customer.name]
 * @param {string} [params.customer.email]
 * @param {string} [params.customer.taxID]
 * @returns {Promise<object>}
 */
async function createCharge({ correlationID, value, customer, expiresIn }) {
  const client = getClient();

  const body = {
    correlationID,
    value, // em centavos
  };

  if (expiresIn) body.expiresIn = expiresIn;

  if (customer) {
    body.customer = {};
    if (customer.name) body.customer.name = customer.name;
    if (customer.email) body.customer.email = customer.email;
    if (customer.taxID) body.customer.taxID = customer.taxID;
  }

  const { data } = await client.post('/api/v1/charge', body);
  return data.charge || data;
}

// ─── Consultar cobrança ─────────────────────────────────────────────

/**
 * Consulta uma cobrança pelo ID ou correlationID.
 * @param {string} id
 * @returns {Promise<object>}
 */
async function getCharge(id) {
  const client = getClient();
  const { data } = await client.get(`/api/v1/charge/${id}`);
  return data.charge || data;
}

// ─── Listar cobranças ───────────────────────────────────────────────

/**
 * Lista cobranças com paginação.
 * @param {object} [params]
 * @param {number} [params.page]
 * @param {number} [params.pageSize]
 * @returns {Promise<object>}
 */
async function listCharges({ page = 1, pageSize = 20 } = {}) {
  const client = getClient();
  const { data } = await client.get('/api/v1/charge', { params: { page, pageSize } });
  return data;
}

// ─── Criar transferência ────────────────────────────────────────────

/**
 * Envia Pix via OpenPix.
 *
 * @param {object} params
 * @param {string} params.value              - Valor em centavos
 * @param {string} params.pixKey             - Chave Pix do destinatário
 * @param {string} [params.description]      - Descrição
 * @param {string} [params.correlationID]    - ID interno
 * @returns {Promise<object>}
 */
async function createTransfer({ value, pixKey, description = '', correlationID }) {
  const client = getClient();

  const body = {
    value, // em centavos
    pixKey,
    description,
  };

  if (correlationID) body.correlationID = correlationID;

  const { data } = await client.post('/api/v1/transfer', body);
  return data.transfer || data;
}

// ─── Consultar transferência ────────────────────────────────────────

/**
 * Consulta uma transferência pelo ID.
 * @param {string} id
 * @returns {Promise<object>}
 */
async function getTransfer(id) {
  const client = getClient();
  const { data } = await client.get(`/api/v1/transfer/${id}`);
  return data.transfer || data;
}

// ─── Webhooks ───────────────────────────────────────────────────────

/**
 * Registra um webhook no OpenPix.
 * @param {string} url   - URL de callback
 * @param {string} event - Evento (ex: PAYMENT_RECEIVED)
 * @returns {Promise<object>}
 */
async function createWebhook(url, event = 'PAYMENT_RECEIVED') {
  const client = getClient();
  const { data } = await client.post('/api/v1/webhook', { url, event });
  return data.webhook || data;
}

/**
 * Lista webhooks registrados.
 * @returns {Promise<object>}
 */
async function listWebhooks() {
  const client = getClient();
  const { data } = await client.get('/api/v1/webhook');
  return data;
}

/**
 * Remove um webhook pelo ID.
 * @param {string} id
 * @returns {Promise<object>}
 */
async function deleteWebhook(id) {
  const client = getClient();
  const { data } = await client.delete(`/api/v1/webhook/${id}`);
  return data;
}

module.exports = {
  createCharge,
  getCharge,
  listCharges,
  createTransfer,
  getTransfer,
  createWebhook,
  listWebhooks,
  deleteWebhook,
};
