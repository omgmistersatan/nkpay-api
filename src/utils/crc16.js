/**
 * CRC16-CCITT (polinômio 0x1021) — padrão BR Code / Pix.
 * Calcula o checksum sobre uma string e retorna 4 caracteres hex maiúculos.
 */

const CRC_TABLE = (() => {
  const table = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
    table[i] = crc;
  }
  return table;
})();

/**
 * Calcula o CRC16-CCITT de uma string.
 * @param {string} str - String de entrada
 * @returns {string} Checksum de 4 caracteres hex (ex: "A3B1")
 */
function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc = (crc << 8) ^ CRC_TABLE[(crc >> 8) ^ str.charCodeAt(i)];
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

module.exports = { crc16 };
