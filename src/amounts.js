function normalizeAmountString(amountStr) {
    return amountStr.trim().replace(",", ".");
  }
  
  function parseDecimalToInt(amountStr, decimals) {
    const s = normalizeAmountString(amountStr);
    if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("Invalid amount format. Example: 1234.56");
  
    const [whole, frac = ""] = s.split(".");
    if (frac.length > decimals) throw new Error(`Too many decimals. Max is ${decimals}.`);
  
    const fracPadded = frac.padEnd(decimals, "0");
    const asStr = (whole + fracPadded).replace(/^0+(?=\d)/, ""); // keep at least one digit
    return BigInt(asStr);
  }
  
  function formatIntToDecimal(amountInt, decimals) {
    const s = amountInt.toString();
    const pad = s.padStart(decimals + 1, "0");
    const whole = pad.slice(0, -decimals);
    const fracRaw = pad.slice(-decimals);
    const frac = fracRaw.replace(/0+$/, "");
    return frac ? `${whole}.${frac}` : whole;
  }
  
  module.exports = { parseDecimalToInt, formatIntToDecimal, normalizeAmountString };
  