/**
 * Controller Pix — manipula as requisições HTTP.
 */

const pixService = require('../services/pixService');
const { generatePayload } = require('../services/pixPayload');
const { generateQRCodeDataURL, generateQRCodeBuffer, generateQRCodeSVG } = require('../services/qrCode');
const env = require('../config/env');

// ─── POST /pix/charge ──────────────────────────────────────────────
async function createCharge(req, res) {
  try {
    const { pixKey, amount, ownerName, ownerCity, description, txid, dueDate } = req.body;
    const charge = await pixService.createCharge({
      pixKey, amount, ownerName, ownerCity, description, txid, dueDate,
    });
    res.status(201).json({ success: true, data: charge });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── POST /pix/qrcode ──────────────────────────────────────────────
async function generateQRCode(req, res) {
  try {
    const { pixKey, amount, ownerName, ownerCity, description, format } = req.body;
    const payload = generatePayload({
      pixKey,
      ownerName: ownerName || env.pix.ownerName,
      ownerCity: ownerCity || env.pix.ownerCity,
      amount, description,
    });
    const fmt = format || 'dataurl';
    if (fmt === 'buffer') {
      const buffer = await generateQRCodeBuffer(payload);
      res.setHeader('Content-Type', 'image/png');
      return res.send(buffer);
    }
    if (fmt === 'svg') {
      const qrCode = await generateQRCodeSVG(payload);
      return res.json({ success: true, data: { qrCode, payload, format: 'svg' } });
    }
    const qrCode = await generateQRCodeDataURL(payload);
    res.json({ success: true, data: { qrCode, payload, format: 'dataurl' } });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── POST /pix/payload ─────────────────────────────────────────────
function generatePixPayload(req, res) {
  try {
    const { pixKey, amount, ownerName, ownerCity, description, txid } = req.body;
    const payload = generatePayload({
      pixKey,
      ownerName: ownerName || env.pix.ownerName,
      ownerCity: ownerCity || env.pix.ownerCity,
      amount, description, txid,
    });
    res.json({ success: true, data: { payload, pixKey, amount: amount || null, txid: txid || null } });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── POST /pix/send ────────────────────────────────────────────────
async function sendPix(req, res) {
  try {
    const { pixKey, amount, ownerName, ownerCity, description } = req.body;
    const result = await pixService.sendPix({ pixKey, amount, ownerName, ownerCity, description });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── GET /pix/transaction/:id ──────────────────────────────────────
async function getTransaction(req, res) {
  const tx = await pixService.getTransaction(req.params.id);
  if (!tx) return res.status(404).json({ success: false, error: 'Transação não encontrada' });
  res.json({ success: true, data: tx });
}

// ─── GET /pix/transactions ─────────────────────────────────────────
async function listTransactions(req, res) {
  const results = await pixService.listTransactions(req.query.status);
  res.json({ success: true, data: results, total: results.length });
}

// ─── POST /pix/simulate/:id ────────────────────────────────────────
async function simulatePayment(req, res) {
  if (env.nodeEnv === 'production') {
    return res.status(403).json({ success: false, error: 'Não disponível em produção' });
  }
  try {
    const result = await pixService.simulatePayment(req.params.id, req.body.payer);
    if (!result) return res.status(404).json({ success: false, error: 'Transação não encontrada' });
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── POST /pix/webhook ─────────────────────────────────────────────
async function handleWebhook(req, res) {
  try {
    const result = await pixService.handleWebhook(req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── POST /pix/webhook/register ────────────────────────────────────
async function registerWebhook(req, res) {
  try {
    const { url } = req.body;
    if (!url) return res.status(400).json({ success: false, error: 'url é obrigatória' });
    const result = await pixService.registerWebhook(url);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── GET /pix/key-types ────────────────────────────────────────────
function getKeyTypes(req, res) {
  res.json({ success: true, data: pixService.getKeyTypes() });
}

// ─── GET /pix/validate-key ─────────────────────────────────────────
function validatePixKey(req, res) {
  const { key, type } = req.query;
  if (!key || !type) {
    return res.status(400).json({ success: false, error: 'Parâmetros key e type são obrigatórios' });
  }
  res.json({ success: true, data: { key, type, valid: pixService.validatePixKey(key, type) } });
}

// ─── POST /pix/auto-payment ────────────────────────────────────────
async function createAutoPayment(req, res) {
  try {
    const { pixKey, amount, frequency, startDate, endDate, ownerName, ownerCity, description, maxPayments } = req.body;
    const result = await pixService.createAutoPayment({
      pixKey, amount, frequency, startDate, endDate,
      ownerName, ownerCity, description, maxPayments,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
}

// ─── GET /pix/auto-payment/:id ─────────────────────────────────────
async function getAutoPayment(req, res) {
  const result = await pixService.getAutoPayment(req.params.id);
  if (!result) return res.status(404).json({ success: false, error: 'Pagamento automático não encontrado' });
  res.json({ success: true, data: result });
}

// ─── GET /pix/auto-payments ────────────────────────────────────────
async function listAutoPayments(req, res) {
  const results = await pixService.listAutoPayments(req.query.status);
  res.json({ success: true, data: results, total: results.length });
}

// ─── DELETE /pix/auto-payment/:id ──────────────────────────────────
async function cancelAutoPayment(req, res) {
  const result = await pixService.cancelAutoPayment(req.params.id);
  if (!result) return res.status(404).json({ success: false, error: 'Pagamento automático não encontrado' });
  res.json({ success: true, data: result, message: 'Pagamento automático cancelado' });
}

// ─── POST /pix/auto-payment/process ────────────────────────────────
async function processAutoPayments(req, res) {
  if (env.nodeEnv === 'production') {
    return res.status(403).json({ success: false, error: 'Não disponível em produção' });
  }
  const results = await pixService.processAutoPayments();
  res.json({ success: true, data: results, total: results.length });
}

// ─── GET /health ────────────────────────────────────────────────────
function healthCheck(req, res) {
  res.json({
    status: 'ok',
    service: 'nkpay-api',
    version: '1.0.0',
    syncpay: pixService.useSyncPay ? 'connected' : 'local-mode',
    timestamp: new Date().toISOString(),
  });
}

module.exports = {
  createCharge, generateQRCode, generatePixPayload, sendPix,
  getTransaction, listTransactions, simulatePayment,
  handleWebhook, registerWebhook,
  getKeyTypes, validatePixKey,
  createAutoPayment, getAutoPayment, listAutoPayments, cancelAutoPayment, processAutoPayments,
  healthCheck,
};
