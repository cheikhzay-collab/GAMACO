// src/services/logger.js
// Lightweight client error logger (standalone MySQL backend mode).

export async function logError(error, extraInfo = {}) {
  console.error('[ErrorLogger]', error, extraInfo);
}

export default logError;
