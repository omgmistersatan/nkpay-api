/**
 * Gerador de payload Pix (BR Code / EMV TLV).
 *
 * Referência: Manual de Padrões para Iniciação do Pix (BACEN)
 * Estrutura TLV: [Tag (2 dígitos)][Tamanho (2 dígitos)][Valor]
 */

const { crc16 } = require('../utils/crc16');

/**
 * Monta um campo TLV (Tag-Length-Value).
 * @param {string} tag  - Código do campo (2 dígitos)
 * @param {string} value - Valor do campo
 * @returns {string}
 */
function tlv(tag, value) {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

/**
 * Remove acentos e caracteres especiais de uma string.
 * @param {string} str
 * @returns {string}
 */
function stripAccents(str) {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Gera o payload Pix estático (para Copia e Cola / QR Code).
 *
 * @param {object} options
 * @param {string} options.pixKey        - Chave Pix do destinatário
 * @param {string} [options.ownerName]   - Nome do titular (até 25 chars)
 * @param {string} [options.ownerCity]   - Cidade do titular (até 15 chars)
 * @param {string} [options.amount]      - Valor em BRL (ex: "10.50"). Opcional para QR estático.
 * @param {string} [options.description] - Descrição do pagamento (até 25 chars)
 * @param {string} [options.txid]        - ID da transação (até 25 chars). Se informado, gera dinâmico.
 * @returns {string} Payload Pix completo (Copia e Cola)
 */
function generatePayload({
  pixKey,
  ownerName = '',
  ownerCity = '',
  amount = '',
  description = '',
  txid = '',
}) {
  // Validações
  if (!pixKey) throw new Error('pixKey é obrigatória');

  const cleanName = stripAccents(ownerName).substring(0, 25);
  const cleanCity = stripAccents(ownerCity).substring(0, 15);

  // --- Merchant Account Information (Tag 26) ---
  // GUI BR.GOV.BCB.PIX = 00 (padrão Pix)
  let merchantInfo = tlv('00', 'BR.GOV.BCB.PIX') + tlv('01', pixKey);

  // Se tiver txid, adiciona no campo 02 da tag 26 (Pix dinâmico)
  if (txid) {
    merchantInfo += tlv('02', txid.substring(0, 25));
  }

  // --- Payload Content (Tags na ordem BR Code) ---
  let payload = '';

  payload += tlv('00', '01');                          // Payload Format Indicator
  payload += tlv('01', txid ? '12' : '11');            // Point of Initiation (11 = estático, 12 = dinâmico)
  payload += tlv('26', merchantInfo);                   // Merchant Account Information
  payload += tlv('52', '0000');                         // Merchant Category Code (MCC)
  payload += tlv('53', '986');                          // Transaction Currency (BRL)

  // Valor (Tag 54) — opcional
  if (amount && parseFloat(amount) > 0) {
    payload += tlv('54', parseFloat(amount).toFixed(2));
  }

  payload += tlv('58', 'BR');                           // Country Code

  if (cleanName) payload += tlv('59', cleanName);       // Merchant Name
  if (cleanCity) payload += tlv('60', cleanCity);       // Merchant City

  payload += tlv('62', tlv('05', txid || '**'));        // Additional Data Field (txid)

  // CRC16 — Tag 63 (placeholder + checksum)
  const payloadWithCrc = payload + '6304';
  const crc = crc16(payloadWithCrc);
  return payloadWithCrc + crc;
}

/**
 * Gera um payload Pix para transferência imediata (envio de Pix).
 *
 * @param {object} options
 * @param {string} options.pixKey      - Chave Pix do destinatário
 * @param {string} options.amount      - Valor em BRL (obrigatório para envio)
 * @param {string} [options.ownerName] - Nome do destinatário
 * @param {string} [options.ownerCity] - Cidade do destinatário
 * @returns {string}
 */
function generateTransferPayload({ pixKey, amount, ownerName = '', ownerCity = '' }) {
  if (!amount || parseFloat(amount) <= 0) {
    throw new Error('amount é obrigatório e deve ser maior que zero');
  }

  return generatePayload({
    pixKey,
    ownerName: ownerName || 'DESTINATARIO',
    ownerCity: ownerCity || 'SAO PAULO',
    amount,
    txid: '',
  });
}

module.exports = { generatePayload, generateTransferPayload, stripAccents, tlv };
