import { and, asc, eq, isNull } from "drizzle-orm";
import { adminUser, order, orderItem } from "@/db/schema";
import type { Db } from "@/lib/db/client";
import type { EmailMessage, EmailSender } from "./email";
import { formatPenceExact } from "./money";
import { paymentLine } from "./order-status";
import { loadContact } from "./contact-public";
import { fullAddress, phoneDisplay, telHref, type Contact } from "./contact-format";

// Order emails (R6.11, R11.10, R13.10).
//  - Customer confirmation: number, items, total, payment status, allergen
//    reminder, shop phone, and the private order-page link.
//  - Shop backup alert: number, items, payment, note. NEVER the customer's
//    contact details (R13.10).
// Every piece of customer-supplied text is HTML-escaped; subjects are built
// only from numbers so they cannot be used for header injection.

export type EmailOrder = {
  number: number;
  token: string;
  type: "delivery" | "collection";
  name: string;
  phone?: string | null;
  address?: string | null;
  postcode?: string | null;
  paymentMethod: "card" | "cash";
  paymentStatus: string;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  note: string | null;
  rejectionReason?: string | null;
  items: { name: string; quantity: number; options: { name: string; priceChange: number }[]; lineTotal: number }[];
};

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function deliveryLocation(o: Pick<EmailOrder, "address" | "postcode">): string | null {
  const parts = [o.address?.trim(), o.postcode?.trim()].filter((x): x is string => Boolean(x));
  return parts.length > 0 ? parts.join(", ") : null;
}

const itemText = (i: EmailOrder["items"][number]) =>
  `${i.quantity} x ${i.name}${i.options.length ? ` (${i.options.map((o) => o.name).join(", ")})` : ""}`;

export function renderCustomerEmail(o: EmailOrder, siteUrl: string, contact: Contact): EmailMessage & { subject: string } {
  const link = `${siteUrl}/order/${o.token}`;
  const phone = phoneDisplay(contact.phone);
  const address = fullAddress(contact);
  const deliverTo = o.type === "delivery" ? deliveryLocation(o) : null;
  const allergen =
    `Allergies or intolerances? Check the allergen information at ${siteUrl}/allergens, and call us on ${phone} before you eat if you are unsure.` +
    (o.type === "delivery" ? " A printed allergen list is included in your delivery bag." : "");
  const totals = [
    ["Subtotal", formatPenceExact(o.subtotal)],
    ...(o.deliveryFee ? [["Delivery", formatPenceExact(o.deliveryFee)]] : []),
    ...(o.discount ? [["Offer", `-${formatPenceExact(o.discount)}`]] : []),
    ["Total", formatPenceExact(o.total)],
  ];
  const how = o.type === "delivery" ? (deliverTo ? `Delivery to ${deliverTo}` : "Delivery") : `Collection from ${address}`;

  const text = [
    `Thanks ${o.name}, we've got your order.`,
    "",
    `Order number: ${o.number}`,
    how,
    "",
    ...o.items.map((i) => `${itemText(i)}  ${formatPenceExact(i.lineTotal)}`),
    "",
    ...totals.map(([k, v]) => `${k}: ${v}`),
    `Payment: ${paymentLine(o)}`,
    ...(o.note ? ["", `Your note: ${o.note}`] : []),
    "",
    `Track your order: ${link}`,
    "",
    allergen,
    "",
    `Food Haus, ${address}. Phone ${phone}.`,
  ].join("\n");

  const isCardPaid = o.paymentMethod === "card" && o.paymentStatus === "paid";
  const badge = isCardPaid
    ? { bg: "#dcfce7", fg: "#166534", label: "✓ Payment Complete · Order Placed" }
    : o.paymentMethod === "cash"
      ? { bg: "#fef3c7", fg: "#92400e", label: "✓ Order Placed · Pay Cash" }
      : { bg: "#e5e7eb", fg: "#111827", label: "✓ Order Placed" };

  const rows = o.items
    .map(
      (i) =>
        `<tr><td style="padding:10px 0;border-bottom:1px solid #f0ebe3;font-size:14px;color:#18181b;line-height:1.4">${escapeHtml(itemText(i))}</td><td align="right" style="padding:10px 0 10px 12px;border-bottom:1px solid #f0ebe3;font-size:14px;font-weight:700;color:#18181b;white-space:nowrap">${formatPenceExact(i.lineTotal)}</td></tr>`,
    )
    .join("");
  const totalRows = totals
    .map(([k, v]) => {
      const isTotal = k === "Total";
      const isOffer = k === "Offer";
      const color = isOffer ? "#15803d" : isTotal ? "#111111" : "#52525b";
      const weight = isTotal ? "800" : isOffer ? "700" : "600";
      const size = isTotal ? "16px" : "14px";
      const top = isTotal ? "border-top:1px solid #e5ddd2;padding-top:10px;" : "";
      return `<tr><td style="padding:4px 0;${top}font-size:${size};font-weight:${weight};color:${color}">${k}</td><td align="right" style="padding:4px 0;${top}font-size:${size};font-weight:${weight};color:${color};white-space:nowrap">${v}</td></tr>`;
    })
    .join("");

  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:0;background:#f7f3ed;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f3ed;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6dfd5;border-radius:16px;overflow:hidden">
<tr><td style="background:#101010;padding:20px 24px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td>
        <div style="font-size:22px;font-weight:900;letter-spacing:1.2px;color:#ffffff;line-height:1">FOOD <span style="color:#F47B20">HAUS</span></div>
        <div style="margin-top:4px;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#d4d4d8">100% Halal · Luton</div>
      </td>
      <td align="right" valign="middle">
        <span style="display:inline-block;background:#262626;border:1px solid #3f3f46;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:800;color:#F47B20;white-space:nowrap">Order #${o.number}</span>
      </td>
    </tr>
  </table>
</td></tr>
<tr><td style="padding:24px">
  <div style="display:inline-block;background:${badge.bg};color:${badge.fg};font-size:12px;font-weight:800;padding:6px 12px;border-radius:999px;margin-bottom:14px">${badge.label}</div>
  <h1 style="margin:0 0 8px;font-size:22px;line-height:1.25;color:#111111">Thanks ${escapeHtml(o.name)}, we've got your order!</h1>
  <p style="margin:0 0 18px;font-size:14px;color:#52525b"><strong>${escapeHtml(how)}</strong></p>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #101010;margin-bottom:12px">${rows}</table>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2;border-radius:12px;padding:12px 14px;margin-bottom:16px">${totalRows}</table>

  <p style="margin:0 0 16px;font-size:14px;font-weight:700;color:#18181b">${escapeHtml(paymentLine(o))}</p>
  ${o.note ? `<div style="margin:0 0 18px;padding:12px 14px;background:#f4f4f5;border-radius:10px;font-size:13px;color:#27272a"><strong>Your note:</strong> ${escapeHtml(o.note)}</div>` : ""}

  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px">
    <tr><td style="background:#F47B20;border-radius:999px">
      <a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:800;color:#101010;text-decoration:none">Track your live order →</a>
    </td></tr>
  </table>

  <div style="background:#fff4e8;border-left:4px solid #F47B20;padding:12px 14px;border-radius:8px;font-size:12.5px;line-height:1.5;color:#3f3f46">${escapeHtml(allergen)}</div>
</td></tr>
<tr><td style="background:#faf7f2;border-top:1px solid #ece5db;padding:16px 24px;font-size:12px;color:#71717a;line-height:1.5">
  <strong style="color:#18181b">Food Haus</strong> · ${escapeHtml(address)}<br>
  Phone: ${escapeHtml(phone)}
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

  return { to: "", subject: `Food Haus order ${o.number} confirmed`, text, html };
}

export function renderRejectionEmail(o: EmailOrder, siteUrl: string, contact: Contact): EmailMessage & { subject: string } {
  const base = siteUrl.replace(/\/+$/, "");
  const link = `${base}/order/${o.token}`;
  const menuLink = `${base}/menu`;
  const phone = phoneDisplay(contact.phone);
  const tel = telHref(contact.phone);
  const address = fullAddress(contact);
  const reason = o.rejectionReason?.trim() || null;

  const isCardPaid = o.paymentMethod === "card" && o.paymentStatus === "paid";
  const isCardRefunded = o.paymentMethod === "card" && o.paymentStatus === "refunded";
  const totalFormatted = formatPenceExact(o.total);

  const totals = [
    ["Subtotal", formatPenceExact(o.subtotal)],
    ...(o.deliveryFee ? [["Delivery", formatPenceExact(o.deliveryFee)]] : []),
    ...(o.discount ? [["Offer", `-${formatPenceExact(o.discount)}`]] : []),
    ["Total", totalFormatted],
  ];

  const paymentText = isCardPaid
    ? [
        "Don't worry about your online payment.",
        `You paid ${totalFormatted} online by card. Your refund will be processed within 10 minutes.`,
        `If you haven't received your refund after 10 minutes, please call us on ${phone} and quote Order #${o.number} so we can sort it out straight away.`,
      ]
    : isCardRefunded
      ? [
          `Your online payment of ${totalFormatted} has been refunded.`,
          `If you have any questions, please call us on ${phone} and quote Order #${o.number}.`,
        ]
      : [
          "No online payment was taken for this order.",
          `If you have any questions, please call us on ${phone} and quote Order #${o.number}.`,
        ];

  const text = [
    `Sorry ${o.name}, we couldn't take your ${o.type} order.`,
    "",
    `Order number: #${o.number}`,
    ...(reason ? [`Reason: ${reason}`] : []),
    "",
    ...paymentText,
    "",
    ...o.items.map((i) => `${itemText(i)}  ${formatPenceExact(i.lineTotal)}`),
    "",
    ...totals.map(([k, v]) => `${k}: ${v}`),
    "",
    `View order details: ${link}`,
    `Order again: ${menuLink}`,
    "",
    `Food Haus, ${address}. Phone ${phone}.`,
  ].join("\n");

  const rows = o.items
    .map(
      (i) =>
        `<tr><td style="padding:10px 0;border-bottom:1px solid #f0ebe3;font-size:14px;color:#18181b;line-height:1.4">${escapeHtml(itemText(i))}</td><td align="right" style="padding:10px 0 10px 12px;border-bottom:1px solid #f0ebe3;font-size:14px;font-weight:700;color:#18181b;white-space:nowrap">${formatPenceExact(i.lineTotal)}</td></tr>`,
    )
    .join("");
  const totalRows = totals
    .map(([k, v]) => {
      const isTotal = k === "Total";
      const isOffer = k === "Offer";
      const color = isOffer ? "#15803d" : isTotal ? "#111111" : "#52525b";
      const weight = isTotal ? "800" : isOffer ? "700" : "600";
      const size = isTotal ? "16px" : "14px";
      const top = isTotal ? "border-top:1px solid #e5ddd2;padding-top:10px;" : "";
      return `<tr><td style="padding:4px 0;${top}font-size:${size};font-weight:${weight};color:${color}">${k}</td><td align="right" style="padding:4px 0;${top}font-size:${size};font-weight:${weight};color:${color};white-space:nowrap">${v}</td></tr>`;
    })
    .join("");

  const paymentHtml = isCardPaid
    ? `<div style="margin:0 0 18px;padding:14px 16px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:8px;font-size:14px;line-height:1.55;color:#18181b">
        <p style="margin:0 0 6px;font-weight:800;color:#92400e">Don't worry about your online payment</p>
        <p style="margin:0 0 8px">You paid <strong>${escapeHtml(totalFormatted)}</strong> online by card. Your refund will be processed within <strong>10 minutes</strong>.</p>
        <p style="margin:0">If you haven't received your refund after 10 minutes, please call us on <a href="${escapeHtml(tel)}" style="color:#c2410c;font-weight:800;text-decoration:underline">${escapeHtml(phone)}</a> and quote <strong>Order #${o.number}</strong> so we can sort it out straight away.</p>
      </div>`
    : isCardRefunded
      ? `<div style="margin:0 0 18px;padding:14px 16px;background:#ecfdf5;border-left:4px solid #10b981;border-radius:8px;font-size:14px;line-height:1.55;color:#18181b">
        <p style="margin:0 0 6px;font-weight:800;color:#065f46">Your online payment has been refunded</p>
        <p style="margin:0">Your card payment of <strong>${escapeHtml(totalFormatted)}</strong> has been refunded. If you have any questions, please call us on <a href="${escapeHtml(tel)}" style="color:#c2410c;font-weight:800;text-decoration:underline">${escapeHtml(phone)}</a> and quote <strong>Order #${o.number}</strong>.</p>
      </div>`
      : `<div style="margin:0 0 18px;padding:14px 16px;background:#f4f4f5;border-radius:8px;font-size:14px;line-height:1.55;color:#27272a">
        <p style="margin:0">No online payment was taken for this order. If you have any questions, please call us on <a href="${escapeHtml(tel)}" style="color:#c2410c;font-weight:800;text-decoration:underline">${escapeHtml(phone)}</a> and quote <strong>Order #${o.number}</strong>.</p>
      </div>`;

  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:0;background:#f7f3ed;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f3ed;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6dfd5;border-radius:16px;overflow:hidden">
<tr><td style="background:#101010;padding:20px 24px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td>
        <div style="font-size:22px;font-weight:900;letter-spacing:1.2px;color:#ffffff;line-height:1">FOOD <span style="color:#F47B20">HAUS</span></div>
        <div style="margin-top:4px;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#d4d4d8">100% Halal · Luton</div>
      </td>
      <td align="right" valign="middle">
        <span style="display:inline-block;background:#262626;border:1px solid #3f3f46;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:800;color:#F47B20;white-space:nowrap">Order #${o.number}</span>
      </td>
    </tr>
  </table>
</td></tr>
<tr><td style="padding:24px">
  <div style="display:inline-block;background:#fee2e2;color:#991b1b;font-size:12px;font-weight:800;padding:6px 12px;border-radius:999px;margin-bottom:14px">✕ Order Could Not Be Accepted</div>
  <h1 style="margin:0 0 8px;font-size:22px;line-height:1.25;color:#111111">Sorry ${escapeHtml(o.name)}, we couldn't take your order</h1>
  <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#52525b">We're really sorry for the inconvenience — we were unable to accept your ${escapeHtml(o.type)} order (#${o.number}).</p>

  ${reason ? `<div style="margin:0 0 16px;padding:12px 14px;background:#fef2f2;border-left:4px solid #dc2626;border-radius:8px;font-size:14px;color:#7f1d1d"><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : ""}

  ${paymentHtml}

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #101010;margin-bottom:12px">${rows}</table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2;border-radius:12px;padding:12px 14px;margin-bottom:20px">${totalRows}</table>

  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px">
    <tr><td style="background:#F47B20;border-radius:999px">
      <a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:800;color:#101010;text-decoration:none">View order status →</a>
    </td></tr>
  </table>
  <p style="margin:0;font-size:13px;color:#52525b">
    <a href="${escapeHtml(tel)}" style="color:#c2410c;font-weight:700;text-decoration:underline">Call ${escapeHtml(phone)}</a>
    &nbsp;·&nbsp;
    <a href="${escapeHtml(menuLink)}" style="color:#18181b;font-weight:700;text-decoration:underline">Order again</a>
  </p>
</td></tr>
<tr><td style="background:#faf7f2;border-top:1px solid #ece5db;padding:16px 24px;font-size:12px;color:#71717a;line-height:1.5">
  <strong style="color:#18181b">Food Haus</strong> · ${escapeHtml(address)}<br>
  Phone: ${escapeHtml(phone)}
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

  return { to: "", subject: `Food Haus order ${o.number} could not be accepted`, text, html };
}

export function renderShopEmail(o: EmailOrder, siteUrl?: string): EmailMessage & { subject: string } {
  const isCash = o.paymentMethod === "cash";
  const isPaid = !isCash && o.paymentStatus === "paid";
  const kind = o.type === "delivery" ? "DELIVERY" : "COLLECTION";
  const kindLabel = o.type === "delivery" ? "Delivery" : "Collection";
  const pay = isCash
    ? `UNPAID — Cash on ${o.type === "delivery" ? "delivery" : "collection"} (${formatPenceExact(o.total)} to collect)`
    : isPaid
      ? `PAID online by card (${formatPenceExact(o.total)})`
      : `Payment status: ${o.paymentStatus} (${formatPenceExact(o.total)})`;
  const deliverTo = o.type === "delivery" ? deliveryLocation(o) : null;
  const customerPhone = o.phone?.trim() ? phoneDisplay(o.phone.trim()) : null;
  const telLink = o.phone?.trim() ? `tel:${o.phone.trim().replace(/[^+\d]/g, "")}` : null;
  const adminUrl = siteUrl ? `${siteUrl.replace(/\/+$/, "")}/admin` : null;

  const totals: [string, string][] = [
    ["Subtotal", formatPenceExact(o.subtotal)],
    ...(o.deliveryFee ? [["Delivery fee", formatPenceExact(o.deliveryFee)] as [string, string]] : []),
    ...(o.discount ? [["Discount", `-${formatPenceExact(o.discount)}`] as [string, string]] : []),
    ["Total", formatPenceExact(o.total)],
  ];
  const lines = o.items.map((i) => `${itemText(i)} — ${formatPenceExact(i.lineTotal)}`);

  const text = [
    `New order #${o.number} (${kind})`,
    `Order type: ${kindLabel}`,
    `Payment: ${pay}`,
    "",
    `Customer: ${o.name}`,
    ...(customerPhone ? [`Phone: ${customerPhone}`] : []),
    ...(deliverTo ? [`Delivery location: ${deliverTo}`] : []),
    "",
    "Items:",
    ...lines,
    "",
    ...totals.map(([k, v]) => `${k}: ${v}`),
    ...(o.note ? ["", `Customer note: ${o.note}`] : []),
    ...(adminUrl ? ["", `Log in to the Admin Dashboard to accept and manage this order: ${adminUrl}`] : []),
  ].join("\n");

  const payBg = isPaid ? "#dcfce7" : "#fef3c7";
  const payFg = isPaid ? "#166534" : "#92400e";
  const typeBg = o.type === "delivery" ? "#e0f2fe" : "#f3e8ff";
  const typeFg = o.type === "delivery" ? "#075985" : "#6b21a8";

  const itemRows = o.items
    .map(
      (i) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #ece5db;font-size:14px;color:#111111"><strong>${escapeHtml(itemText(i))}</strong></td><td align="right" style="padding:8px 0 8px 12px;border-bottom:1px solid #ece5db;font-size:14px;font-weight:700;color:#111111;white-space:nowrap">${formatPenceExact(i.lineTotal)}</td></tr>`,
    )
    .join("");
  const totalRows = totals
    .map(([k, v]) => {
      const isTotal = k === "Total";
      return `<tr><td style="padding:4px 0;${isTotal ? "border-top:1px solid #e4e4e7;padding-top:8px;font-weight:800;font-size:15px;color:#111111;" : "font-size:13.5px;color:#52525b;"}">${escapeHtml(k)}</td><td align="right" style="padding:4px 0;${isTotal ? "border-top:1px solid #e4e4e7;padding-top:8px;font-weight:800;font-size:15px;color:#111111;" : "font-size:13.5px;font-weight:600;color:#18181b;"}white-space:nowrap">${escapeHtml(v)}</td></tr>`;
    })
    .join("");

  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:20px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden">
<tr><td style="background:#101010;padding:18px 22px;color:#ffffff">
  <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#F47B20">Food Haus New Order Alert</div>
  <h1 style="margin:6px 0 0;font-size:22px;line-height:1.2;color:#ffffff">Order #${o.number} · ${kindLabel}</h1>
</td></tr>
<tr><td style="padding:20px 22px">
  <div style="margin-bottom:14px">
    <span style="display:inline-block;background:${typeBg};color:${typeFg};font-size:12px;font-weight:800;padding:6px 12px;border-radius:999px;margin:0 6px 6px 0;text-transform:uppercase">${kind}</span>
    <span style="display:inline-block;background:${payBg};color:${payFg};font-size:13px;font-weight:800;padding:6px 12px;border-radius:999px;margin-bottom:6px">${escapeHtml(pay)}</span>
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7f2;border:1px solid #ece5db;border-radius:10px;padding:12px 14px;margin-bottom:16px;font-size:14px;line-height:1.6">
    <tr><td style="color:#52525b;width:130px;vertical-align:top">Customer</td><td style="font-weight:700;color:#111111">${escapeHtml(o.name)}</td></tr>
    ${customerPhone ? `<tr><td style="color:#52525b;vertical-align:top">Phone</td><td style="font-weight:700;color:#111111">${telLink ? `<a href="${escapeHtml(telLink)}" style="color:#c2410c;text-decoration:underline">${escapeHtml(customerPhone)}</a>` : escapeHtml(customerPhone)}</td></tr>` : ""}
    <tr><td style="color:#52525b;vertical-align:top">Order type</td><td style="font-weight:700;color:#111111">${kindLabel}</td></tr>
    ${deliverTo ? `<tr><td style="color:#52525b;vertical-align:top">Delivery location</td><td style="font-weight:700;color:#111111">${escapeHtml(deliverTo)}</td></tr>` : ""}
  </table>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #101010;margin-bottom:12px">${itemRows}</table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:10px;padding:10px 14px;margin-bottom:16px">${totalRows}</table>

  ${o.note ? `<div style="margin:0 0 18px;padding:12px 14px;background:#fff4e8;border-left:4px solid #F47B20;border-radius:8px;font-size:14px;color:#18181b"><strong>Customer note:</strong> ${escapeHtml(o.note)}</div>` : ""}

  ${
    adminUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px">
    <tr><td style="background:#F47B20;border-radius:999px">
      <a href="${escapeHtml(adminUrl)}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:800;color:#101010;text-decoration:none">Open Admin Dashboard →</a>
    </td></tr>
  </table>
  <p style="margin:0;font-size:12.5px;color:#52525b">Log in to your Admin Dashboard to accept, prepare, and see all order details: <a href="${escapeHtml(adminUrl)}" style="color:#c2410c">${escapeHtml(adminUrl)}</a></p>`
      : ""
  }
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  return { to: "", subject: `New order ${o.number} - ${kind} - ${isCash ? "CASH" : "PAID"}`, text, html };
}

export type OrderEmailDeps = {
  db: Db;
  sender: EmailSender | null;
  siteUrl: string;
  /** Shop inbox for the backup alert (R13.10). Optional. */
  shopTo?: string;
};

/**
 * Sends the customer confirmation and the shop alert for a placed order.
 * Never throws (an email problem must never fail or roll back an order), and
 * sends each email at most once: the "sent" timestamp is claimed with a
 * conditional UPDATE BEFORE sending, and released again if sending fails.
 */
export async function sendOrderEmails(deps: OrderEmailDeps, orderId: number): Promise<void> {
  const { db, sender } = deps;
  if (!sender) {
    console.warn("email not configured; skipping order emails", orderId);
    return;
  }
  try {
    const [row] = await db.select().from(order).where(eq(order.id, orderId)).limit(1);
    // Only real, placed orders: card orders get emails after payment is confirmed.
    if (!row || !["received", "preparing", "ready", "out_for_delivery", "completed"].includes(row.status)) return;
    const lines = await db.select().from(orderItem).where(eq(orderItem.orderId, orderId)).orderBy(asc(orderItem.id));
    const data: EmailOrder = {
      number: row.number!,
      token: row.token,
      type: row.type,
      name: row.customerName,
      phone: row.phone,
      address: row.address,
      postcode: row.postcode,
      paymentMethod: row.paymentMethod,
      paymentStatus: row.paymentStatus,
      subtotal: row.subtotal,
      deliveryFee: row.deliveryFee,
      discount: row.discount,
      total: row.total,
      note: row.note,
      items: lines.map((l) => ({ name: l.name, quantity: l.quantity, options: l.options, lineTotal: l.lineTotal })),
    };

    const jobs: { column: "confirmationEmailedAt" | "shopNotifiedAt"; message: EmailMessage }[] = [
      { column: "confirmationEmailedAt", message: { ...renderCustomerEmail(data, deps.siteUrl, (await loadContact(db)).contact), to: row.email } },
    ];
    if (deps.shopTo) jobs.push({ column: "shopNotifiedAt", message: { ...renderShopEmail(data, deps.siteUrl), to: deps.shopTo } });

    for (const job of jobs) {
      const col = order[job.column];
      const claimed = await db
        .update(order)
        .set({ [job.column]: new Date() })
        .where(and(eq(order.id, orderId), isNull(col)))
        .returning({ id: order.id });
      if (claimed.length === 0) continue; // already sent (or being sent) elsewhere
      try {
        await sender.send(job.message);
      } catch (e) {
        await db.update(order).set({ [job.column]: null }).where(eq(order.id, orderId));
        console.error("order email failed", orderId, job.column, e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.error("order emails aborted", orderId, e instanceof Error ? e.message : e);
  }
}

/**
 * Sends a customer rejection email for a rejected order. Never throws so a
 * slow or failing email provider never breaks the admin reject action.
 */
export async function sendOrderRejectedEmail(
  deps: Pick<OrderEmailDeps, "db" | "sender" | "siteUrl">,
  orderId: number,
): Promise<void> {
  const { db, sender } = deps;
  if (!sender) {
    console.warn("email not configured; skipping order rejection email", orderId);
    return;
  }
  try {
    const [row] = await db.select().from(order).where(eq(order.id, orderId)).limit(1);
    if (!row || row.status !== "rejected") return;
    const lines = await db.select().from(orderItem).where(eq(orderItem.orderId, orderId)).orderBy(asc(orderItem.id));
    const data: EmailOrder = {
      number: row.number!,
      token: row.token,
      type: row.type,
      name: row.customerName,
      phone: row.phone,
      address: row.address,
      postcode: row.postcode,
      paymentMethod: row.paymentMethod,
      paymentStatus: row.paymentStatus,
      subtotal: row.subtotal,
      deliveryFee: row.deliveryFee,
      discount: row.discount,
      total: row.total,
      note: row.note,
      rejectionReason: row.rejectionReason,
      items: lines.map((l) => ({ name: l.name, quantity: l.quantity, options: l.options, lineTotal: l.lineTotal })),
    };
    const { contact } = await loadContact(db);
    await sender.send({ ...renderRejectionEmail(data, deps.siteUrl, contact), to: row.email });
  } catch (e) {
    console.error("order rejection email failed", orderId, e instanceof Error ? e.message : e);
  }
}

export type OwnerPaymentAlertDeps = {
  db: Db;
  sender: EmailSender | null;
  fallbackTo?: string;
};

/**
 * Emails active owner accounts (and optional fallback inbox) when Stripe sends a
 * payment anomaly such as a chargeback dispute, amount mismatch, or late payment
 * on an already-cancelled order. Never contains customer PII and never throws.
 */
export async function sendOwnerPaymentAlert(
  deps: OwnerPaymentAlertDeps,
  alert: { kind: string; eventId: string; orderNumber?: number | null; detail: string },
): Promise<void> {
  if (!deps.sender) {
    console.warn("email not configured; skipping owner payment alert", alert.kind, alert.eventId);
    return;
  }
  try {
    const owners = await deps.db
      .select({ email: adminUser.email })
      .from(adminUser)
      .where(and(eq(adminUser.role, "owner"), eq(adminUser.disabled, false)));
    const recipients = [...new Set([...owners.map((o) => o.email), ...(deps.fallbackTo ? [deps.fallbackTo] : [])])];
    if (recipients.length === 0) return;

    const subject = alert.orderNumber
      ? `URGENT Food Haus payment alert: ${alert.kind} (order #${alert.orderNumber})`
      : `URGENT Food Haus payment alert: ${alert.kind}`;
    const text = [
      "Food Haus Stripe Payment Alert",
      "",
      `Type: ${alert.kind}`,
      `Stripe event: ${alert.eventId}`,
      ...(alert.orderNumber ? [`Order number: #${alert.orderNumber}`] : []),
      "",
      alert.detail,
      "",
      "Please review this immediately in the Stripe Dashboard and Food Haus Admin.",
    ].join("\n");
    const html = `<!doctype html><html lang="en"><body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;color:#18181b;background:#fef2f2">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:2px solid #dc2626;border-radius:12px;padding:20px">
  <h1 style="margin:0 0 12px;font-size:18px;color:#b91c1c">Food Haus Stripe Payment Alert</h1>
  <p style="margin:0 0 8px;font-size:14px"><strong>Type:</strong> ${escapeHtml(alert.kind)}</p>
  <p style="margin:0 0 8px;font-size:14px"><strong>Stripe event:</strong> <code>${escapeHtml(alert.eventId)}</code></p>
  ${alert.orderNumber ? `<p style="margin:0 0 12px;font-size:14px"><strong>Order:</strong> #${alert.orderNumber}</p>` : ""}
  <p style="margin:12px 0;padding:12px;background:#fef2f2;border-radius:8px;font-size:14px;line-height:1.5">${escapeHtml(alert.detail)}</p>
  <p style="margin:12px 0 0;font-size:12px;color:#52525b">Review this immediately in the Stripe Dashboard and Food Haus Admin. No customer contact details are included in this alert.</p>
</div></body></html>`;

    for (const to of recipients) {
      try {
        await deps.sender.send({ to, subject, text, html });
      } catch (e) {
        console.error("owner payment alert failed", alert.eventId, e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.error("owner payment alert aborted", alert.eventId, e instanceof Error ? e.message : e);
  }
}
