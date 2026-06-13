/**
 * Rotas da API Pix.
 *
 * POST /pix/charge          - Criar cobrança Pix
 * POST /pix/payload         - Gerar payload (Copia e Cola)
 * POST /pix/qrcode          - Gerar QR Code
 * POST /pix/send            - Enviar Pix (transferência)
 * POST /pix/webhook         - Receber notificação de pagamento
 * POST /pix/simulate/:id    - Simular pagamento (dev)
 * GET  /pix/transaction/:id - Consultar transação
 * GET  /pix/transactions    - Listar transações
 * GET  /pix/key-types       - Listar tipos de chave
 * GET  /pix/validate-key    - Validar chave Pix
 */

const { Router } = require('express');
const ctrl = require('../controllers/pixController');

const router = Router();

// ─── Cobranças ──────────────────────────────────────────────────────
router.post('/charge', ctrl.createCharge);

// ─── Geração de payload e QR Code ──────────────────────────────────
router.post('/payload', ctrl.generatePixPayload);
router.post('/qrcode', ctrl.generateQRCode);

// ─── Envio de Pix ──────────────────────────────────────────────────
router.post('/send', ctrl.sendPix);

// ─── Consultas ──────────────────────────────────────────────────────
router.get('/transaction/:id', ctrl.getTransaction);
router.get('/transactions', ctrl.listTransactions);

// ─── Validação ──────────────────────────────────────────────────────
router.get('/key-types', ctrl.getKeyTypes);
router.get('/validate-key', ctrl.validatePixKey);

// ─── Webhook ────────────────────────────────────────────────────────
router.post('/webhook', ctrl.handleWebhook);
router.post('/webhook/register', ctrl.registerWebhook);

// ─── Simulação (dev) ───────────────────────────────────────────────
router.post('/simulate/:id', ctrl.simulatePayment);

// ─── Pix Automático ────────────────────────────────────────────────
router.post('/auto-payment', ctrl.createAutoPayment);
router.get('/auto-payment/:id', ctrl.getAutoPayment);
router.get('/auto-payments', ctrl.listAutoPayments);
router.delete('/auto-payment/:id', ctrl.cancelAutoPayment);
router.post('/auto-payment/process', ctrl.processAutoPayments);

module.exports = router;
