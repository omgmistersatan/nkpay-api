/**
 * NKPay API — Servidor Express
 *
 * API Pix completa com suporte a:
 * - Criação de cobranças (estática e dinâmica)
 * - Geração de QR Code
 * - Payload Copia e Cola
 * - Envio de Pix (transferências)
 * - Webhooks de notificação
 * - Pix Automático (pagamentos recorrentes)
 * - Simulação de pagamentos (ambiente de desenvolvimento)
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const env = require('./config/env');
const pixRoutes = require('./routes/pix');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { healthCheck } = require('./controllers/pixController');

const app = express();

// ─── Middleware Globais ─────────────────────────────────────────────
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Health Check ───────────────────────────────────────────────────
app.get('/health', healthCheck);

// ─── Rotas Pix ──────────────────────────────────────────────────────
app.use('/pix', pixRoutes);

// ─── Rota raiz ──────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    name: 'NKPay API',
    version: '1.0.0',
    description: 'API Pix completa',
    docs: {
      health: '/health',
      charge: 'POST /pix/charge',
      payload: 'POST /pix/payload',
      qrcode: 'POST /pix/qrcode',
      send: 'POST /pix/send',
      transaction: 'GET /pix/transaction/:id',
      transactions: 'GET /pix/transactions',
      simulate: 'POST /pix/simulate/:id',
      webhook: 'POST /pix/webhook',
      autoPayment: 'POST /pix/auto-payment',
      autoPayments: 'GET /pix/auto-payments',
      processAutoPayments: 'POST /pix/auto-payment/process',
    },
  });
});

// ─── 404 e Error Handler ───────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ─── Start Server ───────────────────────────────────────────────────
app.listen(env.port, () => {
  console.log(`\n🚀 NKPay API rodando em http://localhost:${env.port}`);
  console.log(`📋 Modo: ${env.nodeEnv}`);
  console.log(`🔑 Chave Pix: ${env.pix.key ? env.pix.key.substring(0, 8) + '...' : 'NÃO CONFIGURADA'}`);
  console.log(`📍 Health Check: http://localhost:${env.port}/health`);
  console.log('');
});

module.exports = app;
