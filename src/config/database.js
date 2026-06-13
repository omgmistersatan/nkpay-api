/**
 * Prisma Client singleton.
 * Reutiliza a instância entre hot reloads em desenvolvimento.
 * Fallback: se Prisma não estiver disponível, retorna null.
 */

let prisma = null;

try {
  const { PrismaClient } = require('@prisma/client');

  if (process.env.NODE_ENV === 'production') {
    prisma = new PrismaClient();
  } else {
    if (!globalThis.__prisma) {
      globalThis.__prisma = new PrismaClient();
    }
    prisma = globalThis.__prisma;
  }
} catch (err) {
  console.warn('[DB] Prisma não disponível. Usando armazenamento em memória.');
  console.warn('[DB] Para usar banco de dados, execute: npx prisma generate');
}

module.exports = prisma;
