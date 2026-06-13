/**
 * Serviço de integração com a API do Banco Inter.
 *
 * Referência: https://developers.inter.co/
 * Sandbox: https://cdpj-sandbox.partners.uatinter.co
 * Produção: https://cdpj.partners.bancointer.com.br
 *
 * Autenticação: OAuth 2.0 + mTLS (certificados digitais)
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const env = require('../config/env');

// ─── Token cache ────────────────────────────────────────────────────
let cachedToken = null;
let tokenExpiresAt = 0;

/**
 * Retorna a base URL conforme ambiente (sandbox/produção).
 */
function getBaseURL() {
  return env.inter.sandbox
    ? 'https://cdpj-sandbox.partners.uatinter.co'
    : 'https://cdpj.partners.bancointer.com.br';
}

/**
 * Cria um axios client com mTLS configurado.
 */
function getClient() {
  const certPath = env.inter.certPath;
  const keyPath = env.inter.keyPath;

  const httpsAgentOptions = {};

  if (certPath && keyPath && fs.existsSync(certPath) && fs.existsSync(keyPath)) {
    httpsAgentOptions.cert = fs.readFileSync(certPath);
    httpsAgentOptions.key = fs.readFileSync(keyPath);
    httpsAgentOptions.rejectUnauthorized = !env.inter.sandbox; // Permite self-signed em sandbox
  }

  return axios.create({
    baseURL: getBaseURL(),
    httpsAgent: new (require('https').Agent)(httpsAgentOptions),
    timeout: 15000,
    headers: { 'Content-Type': 'application/json' },
  });
}

// ─── OAuth2 Token ───────────────────────────────────────────────────

/**
 * Obtém um access_token via OAuth2.
 * Cacheia o token até expirar.
 *
 * @returns {Promise<string>}
 */
async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const client = getClient();
  const params = new URLSearchParams();
  params.append('client_id', env.inter.clientId);
  params.append('client_secret', env.inter.clientSecret);
  params.append('grant_type', 'client_credentials');
  params.append('scope', env.inter.scope || 'pix.read pix.write');

  const { data } = await client.post('/oauth/v2/token', params.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });

  cachedToken = data.access_token;
  // Renova 60s antes de expirar
  tokenExpiresAt = Date.now() + ((data.expires_in || 3600) - 60) * 1000;

  return cachedToken;
}

/**
 * Cria um axios client autenticado com Bearer token.
 */
async function getAuthClient() {
  const token = await getAccessToken();
  const client = getClient();
  client.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  return client;
}

// ─── Criar cobrança Pix ─────────────────────────────────────────────

/**
 * Cria uma cobrança Pix (cobrança imediata).
 *
 * @param {object} params
 * @param {string} params.txid            - ID da transação (até 32 chars)
 * @param {number} params.value           - Valor em BRL
 * @param {string} params.pixKey          - Chave Pix do recebedor
 * @param {string} [params.description]   - Descrição (solicitacaoPagador)
 * @param {number} [params.expiration]    - Expiração em segundos (padrão: 3600)
 * @returns {Promise<object>}
 */
async function createCharge({ txid, value, pixKey, description = '', expiration = 3600 }) {
  const client = await getAuthClient();

  const body = {
    calendario: { expiracao: expiration },
    valor: { original: parseFloat(value).toFixed(2) },
    chave: pixKey,
  };

  if (description) {
    body.solicitacaoPagador = description.substring(0, 140);
  }

  const { data } = await client.put(`/pix/v2/cob/${txid}`, body);
  return data;
}

// ─── Consultar cobrança ─────────────────────────────────────────────

/**
 * Consulta o status de uma cobrança Pix.
 *
 * @param {string} txid
 * @returns {Promise<object>}
 */
async function getCharge(txid) {
  const client = await getAuthClient();
  const { data } = await client.get(`/pix/v2/cob/${txid}`);
  return data;
}

// ─── Enviar Pix (transferência) ─────────────────────────────────────

/**
 * Envia um Pix (transferência imediata).
 *
 * @param {object} params
 * @param {number} params.value           - Valor em BRL
 * @param {string} params.pixKey          - Chave Pix do destinatário
 * @param {string} [params.description]   - Descrição
 * @returns {Promise<object>}
 */
async function sendPix({ value, pixKey, description = '' }) {
  const client = await getAuthClient();

  const body = {
    valor: parseFloat(value),
    favorecido: { chave: pixKey },
  };

  if (description) {
    body.descricao = description.substring(0, 140);
  }

  const { data } = await client.post('/banking/v2/pix', body);
  return data;
}

// ─── Consultar Pix recebido ─────────────────────────────────────────

/**
 * Consulta Pix recebidos (extrato).
 *
 * @param {object} [params]
 * @param {string} [params.startDate]  - Data início (AAAA-MM-DD)
 * @param {string} [params.endDate]    - Data fim (AAAA-MM-DD)
 * @returns {Promise<object>}
 */
async function getPixReceived({ startDate, endDate } = {}) {
  const client = await getAuthClient();
  const params = {};
  if (startDate) params.dataInicio = startDate;
  if (endDate) params.dataFim = endDate;

  const { data } = await client.get('/pix/v2/pix', { params });
  return data;
}

// ─── Webhook ────────────────────────────────────────────────────────

/**
 * Configura webhook para receber notificações de Pix.
 *
 * @param {string} pixKey  - Chave Pix para monitorar
 * @param {string} url      - URL de callback
 * @returns {Promise<object>}
 */
async function configureWebhook(pixKey, url) {
  const client = await getAuthClient();
  const { data } = await client.put(`/pix/v2/webhook/${encodeURIComponent(pixKey)}`, {
    webhookUrl: url,
  });
  return data;
}

/**
 * Consulta webhook configurado.
 *
 * @param {string} pixKey
 * @returns {Promise<object>}
 */
async function getWebhook(pixKey) {
  const client = await getAuthClient();
  const { data } = await client.get(`/pix/v2/webhook/${encodeURIComponent(pixKey)}`);
  return data;
}

/**
 * Remove webhook.
 *
 * @param {string} pixKey
 * @returns {Promise<object>}
 */
async function deleteWebhook(pixKey) {
  const client = await getAuthClient();
  const { data } = await client.delete(`/pix/v2/webhook/${encodeURIComponent(pixKey)}`);
  return data;
}

module.exports = {
  getBaseURL,
  getAccessToken,
  createCharge,
  getCharge,
  sendPix,
  getPixReceived,
  configureWebhook,
  getWebhook,
  deleteWebhook,
};
