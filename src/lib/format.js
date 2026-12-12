export function parsePrice(str) {
  if (typeof str === "number") return Math.max(0, Math.round(str));
  if (!str) return 0;
  const cleaned = String(str).toLowerCase().trim();
  if (!cleaned) return 0;
  if (cleaned.includes("k")) {
    const num = parseFloat(cleaned.replace(/[^0-9.,]/g, "").replace(",", "."));
    return Number.isNaN(num) ? 0 : Math.round(num * 1000);
  }
  const digits = cleaned.replace(/[^0-9]/g, "");
  const val = parseInt(digits, 10);
  return Number.isNaN(val) ? 0 : val;
}

export function formatVnd(amount) {
  const n = Number(amount) || 0;
  return n.toLocaleString("vi-VN") + "đ";
}

export function formatShortVnd(amount) {
  const n = Number(amount) || 0;
  if (Math.abs(n) >= 1000000) {
    const tr = n / 1000000;
    return (Number.isInteger(tr) ? tr : tr.toFixed(1).replace(/\.0$/, "")) + "tr";
  }
  if (Math.abs(n) >= 1000) {
    return Math.round(n / 1000) + "k";
  }
  return n + "đ";
}

export function daysBetween(isoDate) {
  if (!isoDate) return 0;
  const ms = Date.now() - new Date(isoDate).getTime();
  return Math.max(0, Math.floor(ms / 86400000));
}

export function formatDateVi(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("vi-VN");
}
