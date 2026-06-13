require('dotenv').config();

const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  pix: {
    key: process.env.PIX_KEY || '',
    keyType: process.env.PIX_KEY_TYPE || 'random',
    ownerName: process.env.PIX_OWNER_NAME || 'NKPay',
    ownerCity: process.env.PIX_OWNER_CITY || 'SAO PAULO',
    ownerDocument: process.env.PIX_OWNER_DOCUMENT || '',
    payerEmail: process.env.PIX_PAYER_EMAIL || 'pagador@email.com',
    payerPhone: process.env.PIX_PAYER_PHONE || '11999999999',
  },

  webhook: {
    baseUrl: process.env.WEBHOOK_BASE_URL || 'http://localhost:3000',
  },

  syncpay: {
    clientId: process.env.SYNCPAY_CLIENT_ID || '',
    clientSecret: process.env.SYNCPAY_CLIENT_SECRET || '',
    baseUrl: process.env.SYNCPAY_BASE_URL || 'https://api.usepaysync.com',
  },

  database: {
    url: process.env.DATABASE_URL || '',
  },
};

module.exports = env;
