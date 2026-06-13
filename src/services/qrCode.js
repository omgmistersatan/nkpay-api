/**
 * Serviço de geração de QR Code Pix.
 *
 * Gera QR Code em formato Base64 (para exibir no front-end)
 * e em formato Buffer (para download).
 */

const QRCode = require('qrcode');

/**
 * Gera QR Code Pix em formato Data URL (base64).
 * @param {string} payload - Payload Pix (Copia e Cola)
 * @returns {Promise<string>} Data URL (data:image/png;base64,...)
 */
async function generateQRCodeDataURL(payload) {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 300,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

/**
 * Gera QR Code Pix em formato Buffer (PNG).
 * @param {string} payload - Payload Pix (Copia e Cola)
 * @returns {Promise<Buffer>}
 */
async function generateQRCodeBuffer(payload) {
  return QRCode.toBuffer(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 300,
  });
}

/**
 * Gera QR Code Pix em formato SVG string.
 * @param {string} payload - Payload Pix (Copia e Cola)
 * @returns {Promise<string>}
 */
async function generateQRCodeSVG(payload) {
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 300,
  });
}

module.exports = {
  generateQRCodeDataURL,
  generateQRCodeBuffer,
  generateQRCodeSVG,
};
