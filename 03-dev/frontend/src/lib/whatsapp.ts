export function buildWhatsAppCsUrl(orderCode?: string): string {
  const rawNumber = process.env.NEXT_PUBLIC_WHATSAPP_CS_NUMBER || "628991957673";
  const cleanNumber = rawNumber.replace(/[^0-9]/g, "") || "628991957673";
  const text = orderCode
    ? `Halo PUMVE, saya butuh bantuan terkait pesanan #${orderCode}.`
    : "Halo PUMVE, saya butuh bantuan terkait produk/pengiriman.";
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(text)}`;
}
