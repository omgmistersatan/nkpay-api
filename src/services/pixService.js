/**
 * Serviço principal de Pix — lógica de negócio.
 *
 * Gerencia:
 * - Criação de cobranças (via OpenPix ou local)
 * - Envio de Pix (via OpenPix ou local)
 * - Consulta de transações (banco de dados)
 * - Webhooks
 * - Pix Automático (recorrência)
 * - Validação de chaves Pix
 */

const { v4: uuidv4 } = require('uuid');
const { generatePayload, generateTransferPayload, stripAccents } = require('./pixPayload');
const { generateQRCodeDataURL } = require('./qrCode');
const syncpay = require('./syncpay');
const prisma = require('../config/database');
const env = require('../config/env');

// ─── Flag: usar SyncPay (detecta automaticamente) ───────────────────
const useSyncPay = syncpay.isConfigured();

// ─── Armazenamento em memória (fallback quando não há banco) ────────
const memTransactions = new Map();
const memAutoPayments = new Map();

// ─── Tipos de chave Pix válidos ───
const PIX_KEY_TYPES = {
  cpf: /^\d{11}$/,
  cnpj: /^\d{14}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phone: /^\+?[1-9]\d{10,14}$/,
  random: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
};

function validatePixKey(key, type) {
  const regex = PIX_KEY_TYPES[type];
  if (!regex) return false;
  return regex.test(key);
}

function getKeyTypes() {
  return Object.keys(PIX_KEY_TYPES).map((t) => ({ type: t, regex: PIX_KEY_TYPES[t].source }));
}

// ═══════════════════════════════════════════════════════════════════════
//  CRIAÇÃO DE COBRANÇA
// ═══════════════════════════════════════════════════════════════════════

async function createCharge({
  pixKey, amount, ownerName = env.pix.ownerName,
  ownerCity = env.pix.ownerCity, description = '',
  txid = '', dueDate = '',
}) {
  if (!pixKey) throw new Error('pixKey é obrigatória');
  if (!amount || amount <= 0) throw new Error('amount deve ser maior que zero');

  const id = txid || uuidv4();
  const now = new Date().toISOString();

  // Gerar payload local
  const payload = generatePayload({
    pixKey, ownerName, ownerCity,
    amount: String(amount), description, txid: id,
  });

  const qrCodeDataURL = await generateQRCodeDataURL(payload);

  let brCode = null;
  let correlationID = id;

  // Se SyncPay estiver configurado, criar cobrança remota
  if (useSyncPay) {
    try {
      const webhookUrl = `${env.webhook.baseUrl}/pix/webhook`;
      const result = await syncpay.createCashIn({
        amount: parseFloat(amount),
        description: description || 'Cobranca NKPay',
        webhookUrl,
        client: {
          name: ownerName || env.pix.ownerName,
          cpf: env.pix.ownerDocument || '00000000000',
          email: env.pix.payerEmail || 'pagador@email.com',
          phone: env.pix.payerPhone || '11999999999',
        },
      });
      brCode = result.pix_code || null;
      correlationID = result.identifier || correlationID;
    } catch (err) {
      console.error('[SyncPay] Erro ao criar cobranca:', err.message);
    }
  }

  // Salvar no banco (ou memória)
  const chargeData = {
    pixKey,
    amount: parseFloat(amount),
    ownerName,
    ownerCity,
    description,
    payload,
    qrCode: qrCodeDataURL,
    brCode,
    correlationID,
    status: 'PENDING',
    type: 'CHARGE',
    dueDate: dueDate || null,
  };

  let saved;
  if (prisma) {
    try {
      saved = await prisma.pixTransaction.create({ data: chargeData });
    } catch (err) {
      console.error('[DB] Erro ao salvar cobrança, usando memória:', err.message);
      saved = { id, ...chargeData, createdAt: now, updatedAt: now };
      memTransactions.set(id, saved);
    }
  } else {
    saved = { id, ...chargeData, createdAt: now, updatedAt: now };
    memTransactions.set(id, saved);
  }

  return {
    id: saved.id || id,
    amount: saved.amount,
    description: saved.description,
    status: saved.status,
    payload: saved.payload,
    qrCode: saved.qrCode,
    brCode: saved.brCode,
    dueDate: saved.dueDate,
    createdAt: saved.createdAt,
  };
}

// ═══════════════════════════════════════════════════════════════════════
//  CONSULTA DE TRANSAÇÃO
// ═══════════════════════════════════════════════════════════════════════

async function getTransaction(id) {
  if (prisma) {
    try {
      return await prisma.pixTransaction.findUnique({ where: { id } });
    } catch (_) { /* fallback */ }
  }
  return memTransactions.get(id) || null;
}

async function listTransactions(statusFilter) {
  if (prisma) {
    try {
      const where = statusFilter ? { status: statusFilter } : {};
      return await prisma.pixTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, pixKey: true, amount: true, description: true,
          status: true, type: true, createdAt: true, paidAt: true,
        },
      });
    } catch (_) { /* fallback */ }
  }

  const results = [];
  for (const [, tx] of memTransactions) {
    if (statusFilter && tx.status !== statusFilter) continue;
    results.push({
      id: tx.id, amount: tx.amount, description: tx.description,
      status: tx.status, createdAt: tx.createdAt, paidAt: tx.paidAt,
    });
  }
  return results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

// ═══════════════════════════════════════════════════════════════════════
//  ENVIO DE PIX (TRANSFERÊNCIA)
// ═══════════════════════════════════════════════════════════════════════

async function sendPix({ pixKey, amount, ownerName = '', ownerCity = '', description = '' }) {
  if (!pixKey) throw new Error('pixKey é obrigatória');
  if (!amount || amount <= 0) throw new Error('amount deve ser maior que zero');

  const id = uuidv4();
  const now = new Date().toISOString();

  const payload = generateTransferPayload({ pixKey, amount, ownerName, ownerCity });

  let syncResult = null;

  // Se SyncPay estiver configurado, enviar Pix real
  if (useSyncPay) {
    try {
      syncResult = await syncpay.createCashOut({
        amount: parseFloat(amount),
        description: description || 'Transferencia NKPay',
        pixKeyType: env.pix.keyType.toUpperCase(),
        pixKey,
        document: {
          type: env.pix.ownerDocument.length === 11 ? 'cpf' : 'cnpj',
          number: env.pix.ownerDocument || '00000000000',
        },
      });
    } catch (err) {
      console.error('[SyncPay] Erro ao enviar Pix:', err.message);
    }
  }

  const txData = {
    pixKey,
    amount: parseFloat(amount),
    ownerName: ownerName || 'DESTINATARIO',
    ownerCity: ownerCity || '',
    description,
    payload,
    correlationID: syncResult?.reference_id || id,
    status: syncResult ? 'PENDING' : (useSyncPay ? 'ERROR' : 'COMPLETED'),
    type: 'TRANSFER',
    paidAt: syncResult ? null : new Date(),
  };

  let saved;
  if (prisma) {
    try {
      saved = await prisma.pixTransaction.create({ data: txData });
    } catch (err) {
      console.error('[DB] Erro ao salvar transferência, usando memória:', err.message);
      saved = { id, ...txData, createdAt: now, updatedAt: now };
      memTransactions.set(id, saved);
    }
  } else {
    saved = { id, ...txData, createdAt: now, updatedAt: now };
    memTransactions.set(id, saved);
  }

  return {
    id: saved.id || id,
    type: 'TRANSFER',
    pixKey: saved.pixKey,
    amount: saved.amount,
    status: saved.status,
    payload: saved.payload,
    createdAt: saved.createdAt,
  };
}

// ═══════════════════════════════════════════════════════════════════════
//  SIMULAÇÃO DE PAGAMENTO (dev)
// ═══════════════════════════════════════════════════════════════════════

async function simulatePayment(id, payerInfo = {}) {
  let tx;

  if (prisma) {
    try {
      tx = await prisma.pixTransaction.findUnique({ where: { id } });
    } catch (_) { /* fallback */ }
  }

  if (!tx) tx = memTransactions.get(id);
  if (!tx) return null;

  if (tx.status === 'PAID') {
    throw new Error('Transação já foi paga anteriormente');
  }

  const updateData = {
    status: 'PAID',
    paidAt: new Date(),
    payerName: payerInfo.name || 'Pagador Simulado',
    payerPixKey: payerInfo.pixKey || env.pix.key,
    payerDocument: payerInfo.document || '***.456.789-**',
  };

  if (prisma) {
    try {
      await prisma.pixTransaction.update({ where: { id }, data: updateData });
      return await prisma.pixTransaction.findUnique({ where: { id } });
    } catch (_) { /* fallback */ }
  }

  Object.assign(tx, updateData);
  memTransactions.set(id, tx);
  return tx;
}

// ═══════════════════════════════════════════════════════════════════════
//  WEBHOOK
// ═══════════════════════════════════════════════════════════════════════

async function handleWebhook(body) {
  const { id, correlationID, status, pix } = body;

  const txId = correlationID || id;
  if (!txId) throw new Error('correlationID ou id é obrigatório no webhook');

  const statusMap = {
    COMPLETED: 'PAID',
    PAGO: 'PAID',
    completed: 'PAID',
    CANCELLED: 'CANCELLED',
    CANCELADO: 'CANCELLED',
    ACTIVE: 'PENDING',
    AGUARDANDO: 'PENDING',
    pending: 'PENDING',
    failed: 'ERROR',
    refunded: 'CANCELLED',
  };    const rawStatus = status;
    const newStatus = syncpay.isConfigured() && syncpay.mapStatus(rawStatus) !== rawStatus
      ? syncpay.mapStatus(rawStatus)
      : (statusMap[rawStatus] || rawStatus);

    if (prisma) {
    try {
      const existing = await prisma.pixTransaction.findFirst({
        where: { OR: [{ id: txId }, { correlationID: txId }] },
      });

      if (!existing) throw new Error(`Transação ${txId} não encontrada`);

      const updateData = { status: newStatus, updatedAt: new Date() };

      if (newStatus === 'PAID') {
        updateData.paidAt = new Date();
        if (pix) {
          updateData.payerName = pix.payerName || pix.originalPayload || null;
          updateData.payerPixKey = pix.payerPixKey || null;
        }
      }

      await prisma.pixTransaction.update({ where: { id: existing.id }, data: updateData });
      return { id: existing.id, status: newStatus, message: 'Webhook processado com sucesso' };
    } catch (err) {
      console.error('[DB] Erro no webhook:', err.message);
      throw err;
    }
  }

  // Fallback: memória
  for (const [key, tx] of memTransactions) {
    if (key === txId || tx.correlationID === txId) {
      tx.status = newStatus;
      tx.updatedAt = new Date().toISOString();
      if (newStatus === 'PAID') {
        tx.paidAt = tx.updatedAt;
        tx.payer = pix || null;
      }
      memTransactions.set(key, tx);
      return { id: key, status: newStatus, message: 'Webhook processado com sucesso' };
    }
  }

  throw new Error(`Transação ${txId} não encontrada`);
}

// ═══════════════════════════════════════════════════════════════════════
//  PIX AUTOMÁTICO (RECORRÊNCIA)
// ═══════════════════════════════════════════════════════════════════════

async function createAutoPayment({
  pixKey, amount, frequency, startDate, endDate = '',
  ownerName = '', ownerCity = '', description = '', maxPayments = 0,
}) {
  if (!pixKey) throw new Error('pixKey é obrigatória');
  if (!amount || amount <= 0) throw new Error('amount deve ser maior que zero');
  if (!frequency) throw new Error('frequency é obrigatória (daily | weekly | monthly | yearly)');
  if (!startDate) throw new Error('startDate é obrigatória');

  const validFreq = ['daily', 'weekly', 'monthly', 'yearly'];
  if (!validFreq.includes(frequency)) {
    throw new Error(`frequency inválida. Use: ${validFreq.join(', ')}`);
  }

  const data = {
    pixKey,
    amount: parseFloat(amount),
    frequency,
    startDate: new Date(startDate),
    endDate: endDate ? new Date(endDate) : null,
    ownerName,
    ownerCity,
    description,
    maxPayments,
    nextExecution: new Date(startDate),
  };

  if (prisma) {
    try {
      return await prisma.autoPayment.create({ data });
    } catch (err) {
      console.error('[DB] Erro ao criar auto payment:', err.message);
    }
  }

  const id = uuidv4();
  const record = { id, ...data, executedPayments: 0, status: 'ACTIVE', createdAt: new Date().toISOString() };
  memAutoPayments.set(id, record);
  return record;
}

async function listAutoPayments(statusFilter) {
  if (prisma) {
    try {
      const where = statusFilter ? { status: statusFilter } : {};
      return await prisma.autoPayment.findMany({ where, orderBy: { createdAt: 'desc' } });
    } catch (_) { /* fallback */ }
  }

  const results = [];
  for (const [, ap] of memAutoPayments) {
    if (statusFilter && ap.status !== statusFilter) continue;
    results.push({ ...ap });
  }
  return results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

async function getAutoPayment(id) {
  if (prisma) {
    try {
      return await prisma.autoPayment.findUnique({ where: { id } });
    } catch (_) { /* fallback */ }
  }
  return memAutoPayments.get(id) || null;
}

async function cancelAutoPayment(id) {
  if (prisma) {
    try {
      return await prisma.autoPayment.update({
        where: { id },
        data: { status: 'CANCELLED', updatedAt: new Date() },
      });
    } catch (_) { /* fallback */ }
  }

  const ap = memAutoPayments.get(id);
  if (!ap) return null;
  ap.status = 'CANCELLED';
  memAutoPayments.set(id, ap);
  return ap;
}

function _calcNextDate(current, frequency) {
  const d = new Date(current);
  switch (frequency) {
    case 'daily':   d.setDate(d.getDate() + 1); break;
    case 'weekly':  d.setDate(d.getDate() + 7); break;
    case 'monthly': d.setMonth(d.getMonth() + 1); break;
    case 'yearly':  d.setFullYear(d.getFullYear() + 1); break;
  }
  return d;
}

async function processAutoPayments() {
  const now = new Date();
  const generated = [];

  let autoPayments;
  if (prisma) {
    try {
      autoPayments = await prisma.autoPayment.findMany({
        where: { status: 'ACTIVE', nextExecution: { lte: now } },
      });
    } catch (_) { /* fallback */ autoPayments = []; }
  }

  if (!autoPayments || autoPayments.length === 0) {
    // Fallback: memória
    autoPayments = [];
    for (const [, ap] of memAutoPayments) {
      if (ap.status !== 'ACTIVE') continue;
      if (new Date(ap.nextExecution) > now) continue;
      autoPayments.push(ap);
    }
  }

  for (const ap of autoPayments) {
    // Verificar limites
    if (ap.maxPayments > 0 && ap.executedPayments >= ap.maxPayments) {
      const updateData = { status: 'COMPLETED', updatedAt: new Date() };
      if (prisma) {
        try { await prisma.autoPayment.update({ where: { id: ap.id }, data: updateData }); } catch (_) {}
      } else {
        ap.status = 'COMPLETED';
        memAutoPayments.set(ap.id, ap);
      }
      continue;
    }
    if (ap.endDate && new Date(ap.endDate) < now) {
      const updateData = { status: 'COMPLETED', updatedAt: new Date() };
      if (prisma) {
        try { await prisma.autoPayment.update({ where: { id: ap.id }, data: updateData }); } catch (_) {}
      } else {
        ap.status = 'COMPLETED';
        memAutoPayments.set(ap.id, ap);
      }
      continue;
    }

    // Gerar transação
    try {
      const tx = await sendPix({
        pixKey: ap.pixKey,
        amount: ap.amount,
        ownerName: ap.ownerName,
        ownerCity: ap.ownerCity,
        description: ap.description || `Auto Pix #${ap.executedPayments + 1}`,
      });

      const nextExec = _calcNextDate(ap.nextExecution, ap.frequency);
      const updateData = {
        executedPayments: ap.executedPayments + 1,
        lastExecuted: new Date(),
        nextExecution: nextExec,
        updatedAt: new Date(),
      };

      if (prisma) {
        try { await prisma.autoPayment.update({ where: { id: ap.id }, data: updateData }); } catch (_) {}
      } else {
        Object.assign(ap, updateData);
        memAutoPayments.set(ap.id, ap);
      }

      generated.push({ autoPaymentId: ap.id, transactionId: tx.id, amount: tx.amount });
    } catch (err) {
      console.error(`[AutoPix] Erro ao processar ${ap.id}:`, err.message);
    }
  }

  return generated;
}

// ─── Registrar webhook no SyncPay ────────────────────────────────

async function registerWebhook(url) {
  if (!useSyncPay) {
    return { message: 'SyncPay não configurado. Webhook registrado localmente.', url };
  }
  try {
    const result = await syncpay.createWebhook({
      title: 'NKPay Webhook',
      url,
      event: 'cashin',
      triggerAllProducts: true,
    });
    return { message: 'Webhook registrado na SyncPay com sucesso', webhookId: result.id, token: result.token };
  } catch (err) {
    console.error('[SyncPay] Erro ao registrar webhook:', err.message);
    throw err;
  }
}

// ─── Consultar saldo SyncPay ──────────────────────────────────────

async function getSyncPayBalance() {
  if (!useSyncPay) return { balance: '0.00', mode: 'local' };
  try {
    const result = await syncpay.getBalance();
    return { balance: result.balance, mode: 'syncpay' };
  } catch (err) {
    console.error('[SyncPay] Erro ao consultar saldo:', err.message);
    return { balance: '0.00', mode: 'error' };
  }
}

module.exports = {
  useSyncPay,
  validatePixKey,
  getKeyTypes,
  createCharge,
  getTransaction,
  listTransactions,
  simulatePayment,
  sendPix,
  handleWebhook,
  createAutoPayment,
  listAutoPayments,
  getAutoPayment,
  cancelAutoPayment,
  processAutoPayments,
  registerWebhook,
  getSyncPayBalance,
};
