import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ExpenseEntry, PetGroomingAppointment, SalesInvoice, Shop } from '../types';
import { formatCurrency, formatDateShort, round2 } from './calculations';

export function formatPdfCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}Rs. ${formatted}`;
}

function sanitizePdfFileName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'export';
}

export function exportToExcel(rows: Record<string, unknown>[], sheetName: string, fileName: string) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
}

function escapeCSVCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCSV(
  rows: Record<string, unknown>[],
  fileName: string,
  headers?: string[]
) {
  const cols =
    headers && headers.length > 0
      ? headers
      : rows.length > 0
      ? Object.keys(rows[0])
      : [];
  const headerLine = cols.map(escapeCSVCell).join(',');
  const dataLines = rows.map((row) => cols.map((col) => escapeCSVCell(row[col])).join(','));
  const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${fileName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportTableToPDF(
  title: string,
  subtitle: string,
  columns: string[],
  rows: (string | number)[][],
  fileName: string
) {
  const doc = new jsPDF({ orientation: columns.length > 7 ? 'landscape' : 'portrait' });
  doc.setFontSize(15);
  doc.setTextColor(15, 118, 110);
  doc.text(title, 14, 16);

  doc.setFontSize(9.5);
  doc.setTextColor(80, 90, 100);
  doc.text(subtitle, 14, 22);

  autoTable(doc, {
    startY: 27,
    head: [columns],
    body: rows,
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 250, 249] },
  });

  doc.save(`${fileName}.pdf`);
}

export type SalesInvoicePdfCopyType = 'CUSTOMER COPY' | 'SHOP COPY' | 'DIGITAL ARCHIVE';

function getInvoiceStatusLabel(status: SalesInvoice['status']): string {
  if (status === 'returned') return 'RETURNED';
  if (status === 'partial_return') return 'PARTIAL RETURN';
  return 'COMPLETED';
}

function renderSalesInvoicePage(
  doc: jsPDF,
  invoice: SalesInvoice,
  shop: Shop,
  copyType: SalesInvoicePdfCopyType
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const rightX = pageWidth - 14;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(15, 118, 110);
  doc.text(shop.shopName || 'Veterinary Pharmacy', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 65, 81);
  if (shop.address) {
    doc.text(shop.address, 14, 21.5, { maxWidth: 112 });
  }
  const shopMeta = [
    shop.mobile ? `Mobile: ${shop.mobile}` : '',
    shop.gstin ? `GSTIN: ${shop.gstin}` : '',
    shop.pharmacyLicense ? `DL/Reg: ${shop.pharmacyLicense}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (shopMeta) {
    doc.text(shopMeta, 14, 27);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`TAX INVOICE (${copyType})`, rightX, 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Invoice No: ${invoice.invoiceNumber}`, rightX, 21.5, { align: 'right' });
  doc.text(
    `Date: ${formatDateShort(invoice.invoiceDate)}  |  Status: ${getInvoiceStatusLabel(invoice.status)}`,
    rightX,
    27,
    { align: 'right' }
  );

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 31, rightX, 31);

  // Customer & Billing metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Customer: ${invoice.customerName}`, 14, 37.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Mobile: ${invoice.customerMobile || '-'}  |  Village/Town: ${invoice.customerVillage || '-'}`,
    14,
    42.5
  );
  doc.text(`Billed By: ${invoice.createdByName || '-'}`, rightX, 37.5, { align: 'right' });
  doc.text(`Payment Mode: ${invoice.paymentMode}`, rightX, 42.5, { align: 'right' });

  // Line items table
  const tableRows = invoice.items.map((item, idx) => [
    idx + 1,
    item.productName,
    item.hsnCode || '-',
    item.batchNumber || '-',
    item.expiryDate ? item.expiryDate.slice(0, 7) : '-',
    item.freeQty > 0 ? `${item.qty}+${item.freeQty}F` : `${item.qty}`,
    item.mrp.toFixed(2),
    item.sellingPrice.toFixed(2),
    `${item.itemDiscountPercent}%`,
    `${item.gstPercent}%`,
    item.totalAmount.toFixed(2),
  ]);

  autoTable(doc, {
    startY: 47,
    head: [['#', 'Medicine / Item', 'HSN', 'Batch', 'Exp', 'Qty', 'MRP', 'Rate', 'Disc', 'GST', 'Total']],
    body: tableRows,
    styles: { fontSize: 7.8, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 8 },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 110;
  let summaryY = lastTableY + 8;

  // Prevent clipping if the item table ended near the bottom of the page
  if (summaryY > pageHeight - 58) {
    doc.addPage();
    summaryY = 20;
  }

  // Right summary block (Tax & Grand Total)
  const labelX = 128;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 65, 81);
  doc.text('Subtotal:', labelX, summaryY);
  doc.text(formatPdfCurrency(invoice.subtotal), rightX, summaryY, { align: 'right' });

  doc.text('Item Discount:', labelX, summaryY + 5);
  doc.text(`-${formatPdfCurrency(invoice.itemDiscountsTotal)}`, rightX, summaryY + 5, {
    align: 'right',
  });

  doc.text(`Bill Discount (${invoice.billDiscountPercent}%):`, labelX, summaryY + 10);
  doc.text(`-${formatPdfCurrency(invoice.billDiscountAmount)}`, rightX, summaryY + 10, {
    align: 'right',
  });

  doc.text('Taxable Value:', labelX, summaryY + 15);
  doc.text(formatPdfCurrency(invoice.taxableTotal), rightX, summaryY + 15, { align: 'right' });

  doc.text('CGST + SGST:', labelX, summaryY + 20);
  doc.text(
    `${formatPdfCurrency(invoice.totalCgst)} + ${formatPdfCurrency(invoice.totalSgst)}`,
    rightX,
    summaryY + 20,
    { align: 'right' }
  );

  doc.text('Round Off:', labelX, summaryY + 25);
  doc.text(
    `${invoice.roundOff >= 0 ? '+' : ''}${invoice.roundOff.toFixed(2)}`,
    rightX,
    summaryY + 25,
    { align: 'right' }
  );

  doc.setDrawColor(15, 118, 110);
  doc.line(labelX, summaryY + 28, rightX, summaryY + 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 118, 110);
  doc.text('Grand Total:', labelX, summaryY + 34);
  doc.text(formatPdfCurrency(invoice.grandTotal), rightX, summaryY + 34, { align: 'right' });

  // Left payment & settlement block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Amount Received: ${formatPdfCurrency(invoice.amountReceived)}`, 14, summaryY + 5);

  doc.setTextColor(
    invoice.balanceDue > 0 ? 185 : 15,
    invoice.balanceDue > 0 ? 28 : 118,
    invoice.balanceDue > 0 ? 28 : 110
  );
  doc.text(`Balance Due: ${formatPdfCurrency(invoice.balanceDue)}`, 14, summaryY + 11);

  let noteOffset = 17;
  if (invoice.returnedAmount > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(180, 83, 9);
    doc.text(
      `Returned / Credited: ${formatPdfCurrency(invoice.returnedAmount)}`,
      14,
      summaryY + noteOffset
    );
    noteOffset += 5.5;
  }

  if (invoice.paymentMode === 'Split') {
    const splitParts = [
      invoice.cashAmount > 0 ? `Cash: ${formatPdfCurrency(invoice.cashAmount)}` : '',
      invoice.upiAmount > 0 ? `UPI: ${formatPdfCurrency(invoice.upiAmount)}` : '',
      invoice.creditAmount > 0 ? `Credit: ${formatPdfCurrency(invoice.creditAmount)}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (splitParts) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(`Split: ${splitParts}`, 14, summaryY + noteOffset);
      noteOffset += 6;
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Veterinary medicines sold are non-returnable after seal is broken.',
    14,
    summaryY + Math.max(25, noteOffset + 3)
  );
  doc.text(
    `Thank you for trusting ${shop.shopName || 'our clinic'}!`,
    14,
    summaryY + Math.max(30, noteOffset + 8)
  );
}

export function downloadSalesInvoicePDF(
  invoice: SalesInvoice,
  shop: Shop,
  copyType: SalesInvoicePdfCopyType = 'CUSTOMER COPY'
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderSalesInvoicePage(doc, invoice, shop, copyType);

  const pageCount = doc.getNumberOfPages();
  const generatedLabel = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const h = doc.internal.pageSize.getHeight();
    const w = doc.internal.pageSize.getWidth();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Digital Record · Generated ${generatedLabel}`, 14, h - 8);
    doc.text(`Page ${i} of ${pageCount}`, w - 14, h - 8, { align: 'right' });
  }

  doc.save(
    `${sanitizePdfFileName(invoice.invoiceNumber)}_${sanitizePdfFileName(copyType)}.pdf`
  );
}

export interface SalesInvoiceBatchPdfEntry {
  invoice: SalesInvoice;
  sourceLabel: string;
}

export interface SalesInvoicesBatchPdfOptions {
  mode: 'register' | 'archive';
  filterLabel: string;
  dateFrom?: string;
  dateTo?: string;
}

export function downloadSalesInvoicesBatchPDF(
  entries: SalesInvoiceBatchPdfEntry[],
  shop: Shop,
  options: SalesInvoicesBatchPdfOptions
) {
  if (entries.length === 0) return;

  const isArchive = options.mode === 'archive';
  const doc = new jsPDF({
    orientation: isArchive ? 'portrait' : 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const rightX = pageWidth - 14;

  // Compute aggregate summary metrics (excluding fully returned invoices from net revenue)
  let totalTaxable = 0;
  let totalGst = 0;
  let totalGrand = 0;
  let totalReceived = 0;
  let totalDue = 0;
  let returnedCount = 0;

  for (const { invoice } of entries) {
    if (invoice.status === 'returned') {
      returnedCount += 1;
      continue;
    }
    totalTaxable += invoice.taxableTotal;
    totalGst += invoice.totalCgst + invoice.totalSgst;
    totalGrand += invoice.grandTotal;
    totalReceived += invoice.amountReceived;
    totalDue += invoice.balanceDue;
  }

  const dateRangeLabel =
    options.dateFrom || options.dateTo
      ? `${options.dateFrom ? formatDateShort(options.dateFrom) : 'Start'} to ${
          options.dateTo ? formatDateShort(options.dateTo) : 'Today'
        }`
      : 'All Dates';

  // Cover / Register Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 118, 110);
  doc.text(shop.shopName || 'Veterinary Pharmacy', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const metaParts = [
    shop.address,
    shop.mobile ? `Ph: ${shop.mobile}` : '',
    shop.gstin ? `GSTIN: ${shop.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (metaParts) {
    doc.text(metaParts, 14, 20.5, { maxWidth: pageWidth - 95 });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isArchive ? 'SALES INVOICES DIGITAL ARCHIVE' : 'SALES INVOICES REGISTER',
    rightX,
    15,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Scope: ${options.filterLabel}  |  Period: ${dateRangeLabel}`, rightX, 20.5, {
    align: 'right',
  });

  // Summary KPI Strip
  const stripY = 25;
  const stripH = 14;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, stripY, pageWidth - 28, stripH, 2, 2, 'FD');

  const kpis = [
    {
      label: 'Invoices',
      value: `${entries.length}${returnedCount > 0 ? ` (${returnedCount} ret.)` : ''}`,
    },
    { label: 'Taxable Value', value: formatPdfCurrency(round2(totalTaxable)) },
    { label: 'Total GST', value: formatPdfCurrency(round2(totalGst)) },
    { label: 'Total Billed', value: formatPdfCurrency(round2(totalGrand)) },
    { label: 'Received', value: formatPdfCurrency(round2(totalReceived)) },
    { label: 'Balance Due', value: formatPdfCurrency(round2(totalDue)) },
  ];

  const colW = (pageWidth - 28) / kpis.length;
  kpis.forEach((kpi, idx) => {
    const x = 14 + idx * colW + 3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x, stripY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x, stripY + 11);
  });

  // Register Table
  const registerRows = entries.map(({ invoice, sourceLabel }, idx) => [
    idx + 1,
    invoice.invoiceNumber,
    formatDateShort(invoice.invoiceDate),
    invoice.customerMobile
      ? `${invoice.customerName} (${invoice.customerMobile})`
      : invoice.customerName,
    sourceLabel,
    invoice.paymentMode,
    round2(invoice.taxableTotal).toFixed(2),
    round2(invoice.totalCgst + invoice.totalSgst).toFixed(2),
    round2(invoice.grandTotal).toFixed(2),
    invoice.balanceDue > 0 ? round2(invoice.balanceDue).toFixed(2) : '-',
    invoice.status === 'returned'
      ? 'Returned'
      : invoice.status === 'partial_return'
      ? 'Partial Ret.'
      : 'Completed',
  ]);

  autoTable(doc, {
    startY: stripY + stripH + 5,
    head: [
      [
        '#',
        'Invoice #',
        'Date',
        'Customer',
        'Source',
        'Mode',
        'Taxable',
        'GST',
        'Grand Total',
        'Due',
        'Status',
      ],
    ],
    body: registerRows,
    styles: { fontSize: isArchive ? 7.2 : 8.2, cellPadding: isArchive ? 1.8 : 2.4 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 7 },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right', fontStyle: 'bold' },
      9: { halign: 'right' },
    },
  });

  // If Digital Archive mode, append full itemized tax invoice page for every selected/filtered invoice
  if (isArchive) {
    for (const { invoice } of entries) {
      doc.addPage('a4', 'portrait');
      renderSalesInvoicePage(doc, invoice, shop, 'DIGITAL ARCHIVE');
    }
  }

  // Stamp consistent footer & page numbers across all pages
  const totalPages = doc.getNumberOfPages();
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const h = doc.internal.pageSize.getHeight();
    const w = doc.internal.pageSize.getWidth();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${shop.shopName || 'Clinic'} · Digital Record Keeping · Exported ${generatedAt}`,
      14,
      h - 8
    );
    doc.text(`Page ${i} of ${totalPages}`, w - 14, h - 8, { align: 'right' });
  }

  const todayStamp = new Date().toISOString().slice(0, 10);
  const modeSlug = isArchive ? 'Full_Invoices_Archive' : 'Invoices_Register';
  doc.save(
    `${sanitizePdfFileName(shop.shopName || 'Clinic')}_Sales_${modeSlug}_${todayStamp}.pdf`
  );
}

export function downloadGroomingReceiptPDF(appt: PetGroomingAppointment, shop: Shop) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const rightX = doc.internal.pageSize.getWidth() - 14;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(180, 83, 9);
  doc.text(shop.shopName || 'Pet Store & Grooming', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (shop.address) doc.text(shop.address, 14, 21.5);
  if (shop.mobile) doc.text(`Mobile: ${shop.mobile}`, 14, 26.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('PET GROOMING RECEIPT', rightX, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Receipt No: ${appt.bookingCode}`, rightX, 21.5, { align: 'right' });
  doc.text(
    `Date: ${formatDateShort(appt.scheduledDate)} ${appt.scheduledTime || ''}`.trim(),
    rightX,
    26.5,
    { align: 'right' }
  );

  doc.setDrawColor(226, 232, 240);
  doc.line(14, 31, rightX, 31);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Owner: ${appt.customerName}`, 14, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Mobile: ${appt.customerMobile || '-'}  |  Pet: ${appt.petName} (${appt.petSpecies}${
      appt.petBreed ? ` - ${appt.petBreed}` : ''
    })`,
    14,
    43.5
  );
  doc.text(`Groomer: ${appt.groomerName || '-'}`, rightX, 38, { align: 'right' });
  doc.text(
    `Payment: ${appt.paymentMode} (${appt.paymentStatus === 'paid' ? 'PAID' : 'PENDING'})`,
    rightX,
    43.5,
    { align: 'right' }
  );

  autoTable(doc, {
    startY: 49,
    head: [['#', 'Grooming Service Included', 'Package']],
    body: appt.services.map((svc, idx) => [idx + 1, svc, appt.packageType || 'Standard']),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 12 } },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 95;
  const sumY = finalY + 10;

  if (appt.groomingNotes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Notes: ${appt.groomingNotes}`, 14, sumY, { maxWidth: 105 });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(55, 65, 81);
  doc.text('Service Fee:', 132, sumY);
  doc.text(formatPdfCurrency(appt.serviceFee), rightX, sumY, { align: 'right' });

  doc.text('Discount:', 132, sumY + 6);
  doc.text(`-${formatPdfCurrency(appt.discountAmount)}`, rightX, sumY + 6, { align: 'right' });

  doc.setDrawColor(180, 83, 9);
  doc.line(132, sumY + 9, rightX, sumY + 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(180, 83, 9);
  doc.text('Total Amount:', 132, sumY + 15);
  doc.text(formatPdfCurrency(appt.totalAmount), rightX, sumY + 15, { align: 'right' });

  const h = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Digital Record · ${shop.shopName || 'Pet Store'}`, 14, h - 8);
  doc.text('Page 1 of 1', rightX, h - 8, { align: 'right' });

  doc.save(`${sanitizePdfFileName(appt.bookingCode)}_Grooming_Receipt.pdf`);
}

export function buildWhatsAppInvoiceText(invoice: SalesInvoice, shop: Shop): string {
  const splitParts =
    invoice.paymentMode === 'Split'
      ? [
          invoice.cashAmount > 0 ? `Cash ${formatCurrency(invoice.cashAmount)}` : '',
          invoice.upiAmount > 0 ? `UPI ${formatCurrency(invoice.upiAmount)}` : '',
          invoice.creditAmount > 0 ? `Credit ${formatCurrency(invoice.creditAmount)}` : '',
        ]
          .filter(Boolean)
          .join(' + ')
      : '';

  const lines = [
    `*${shop.shopName}*`,
    `${shop.address}`,
    `Ph: ${shop.mobile}${shop.gstin ? ` | GSTIN: ${shop.gstin}` : ''}`,
    `--------------------------------`,
    `Invoice: *${invoice.invoiceNumber}*`,
    `Date: ${formatDateShort(invoice.invoiceDate)}`,
    `Customer: ${invoice.customerName}${invoice.customerVillage ? ` (${invoice.customerVillage})` : ''}`,
    `--------------------------------`,
    ...invoice.items.map(
      (i, idx) =>
        `${idx + 1}. ${i.productName} [B:${i.batchNumber}] x ${i.qty}${
          i.freeQty > 0 ? `+${i.freeQty}F` : ''
        } = ${formatCurrency(i.totalAmount)}`
    ),
    `--------------------------------`,
    `Taxable: ${formatCurrency(invoice.taxableTotal)}`,
    `GST (CGST+SGST): ${formatCurrency(invoice.totalCgst + invoice.totalSgst)}`,
    `*Grand Total: ${formatCurrency(invoice.grandTotal)}*`,
    `Paid (${invoice.paymentMode}): ${formatCurrency(invoice.amountReceived)}`,
    splitParts ? `Split Breakdown: ${splitParts}` : '',
    invoice.balanceDue > 0 ? `Balance Due: ${formatCurrency(invoice.balanceDue)}` : `Status: PAID`,
    `Thank you!`,
  ].filter(Boolean);
  return lines.join('\n');
}

// ============================================================================
// FORMATTED ACCOUNTING PDF EXPORTS (SALES REPORTS & PROFIT & LOSS STATEMENTS)
// ============================================================================

function getLastAutoTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || fallback;
}

function drawAccountingLetterhead(
  doc: jsPDF,
  shop: Shop | null,
  documentTitle: string,
  periodLabel: string,
  subtitleMeta: string,
  accentRgb: [number, number, number]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const rightX = pageWidth - 14;

  // Top accent stripe
  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(0, 0, pageWidth, 3, 'F');

  // Left: Clinic / Pharmacy Identity
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.text(shop?.shopName || 'SK Vet Clinic & Pharma', 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  let leftY = 19.5;
  if (shop?.address) {
    doc.text(shop.address, 14, leftY, { maxWidth: 112 });
    leftY += 4.5;
  }
  const regLine = [
    shop?.mobile ? `Ph: ${shop.mobile}` : '',
    shop?.gstin ? `GSTIN: ${shop.gstin}` : '',
    shop?.pharmacyLicense ? `DL/Reg: ${shop.pharmacyLicense}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (regLine) {
    doc.text(regLine, 14, leftY, { maxWidth: 115 });
    leftY += 4.5;
  }

  // Right: Formal Document Title & Accounting Period
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(documentTitle, rightX, 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(periodLabel, rightX, 19.5, { align: 'right' });
  doc.text(subtitleMeta, rightX, 24, { align: 'right' });

  const dividerY = Math.max(leftY + 1.5, 28.5);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(14, dividerY, rightX, dividerY);

  return dividerY + 5;
}

function drawAccountingSignOff(
  doc: jsPDF,
  preparedBy: string,
  cursorY: number
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const rightX = pageWidth - 14;

  let y = cursorY + 10;
  if (y > pageHeight - 34) {
    doc.addPage();
    y = 26;
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, y, rightX, y);

  const sigLineY = y + 14;
  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigLineY, 74, sigLineY);
  doc.line(rightX - 65, sigLineY, rightX, sigLineY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Prepared By: ${preparedBy || 'Clinic Staff'}`, 14, sigLineY + 4.5);
  doc.text('Reviewed By (Accountant / Proprietor)', rightX, sigLineY + 4.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('System-generated accounting report based on recorded GST invoices & ledgers.', 14, sigLineY + 9);
}

function stampAccountingFooters(doc: jsPDF, shopName: string, reportTag: string): void {
  const totalPages = doc.getNumberOfPages();
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const h = doc.internal.pageSize.getHeight();
    const w = doc.internal.pageSize.getWidth();
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, h - 12, w - 14, h - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${shopName || 'Clinic'} · ${reportTag} · Generated ${generatedAt}`, 14, h - 7.5);
    doc.text(`Page ${i} of ${totalPages}`, w - 14, h - 7.5, { align: 'right' });
  }
}

export interface SalesReportPdfParams {
  shop: Shop | null;
  preparedBy: string;
  periodLabel: string;
  startISO: string;
  endISO: string;
  breakdownTitle: string;
  breakdownColumnLabel: string;
  isOutstandingBreakdown: boolean;
  summary: {
    totalInvoices: number;
    totalQty: number;
    grossSales: number;
    totalDiscounts: number;
    gstCollected: number;
    totalReturns: number;
    netSales: number;
    cashColl: number;
    upiColl: number;
    creditSales: number;
    outstandingTotal: number;
  };
  breakdownRows: {
    label: string;
    count: number;
    qty: number;
    net: number;
  }[];
  invoices: SalesInvoice[];
}

export function downloadSalesReportAccountingPDF(params: SalesReportPdfParams) {
  const {
    shop,
    preparedBy,
    periodLabel,
    startISO,
    endISO,
    breakdownTitle,
    breakdownColumnLabel,
    isOutstandingBreakdown,
    summary,
    breakdownRows,
    invoices,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const accent: [number, number, number] = [15, 118, 110]; // Deep Clinic Teal

  let cursorY = drawAccountingLetterhead(
    doc,
    shop,
    'SALES & COLLECTIONS REPORT',
    `Period: ${formatDateShort(startISO)} to ${formatDateShort(endISO)} (${periodLabel})`,
    `Accounting Review Copy  |  Prepared By: ${preparedBy || 'Admin'}`,
    accent
  );

  // Executive Summary KPI Strip (4 tiles)
  const kpiH = 16;
  const kpiGap = 3;
  const kpiW = (pageWidth - 28 - kpiGap * 3) / 4;
  const kpis = [
    {
      label: 'NET SALES (AFTER RETURNS)',
      value: formatPdfCurrency(summary.netSales),
      sub: `${summary.totalInvoices} ${summary.totalInvoices === 1 ? 'bill' : 'bills'} · ${summary.totalQty} ${summary.totalQty === 1 ? 'unit' : 'units'}`,
      color: [15, 118, 110] as [number, number, number],
    },
    {
      label: 'GST COLLECTED',
      value: formatPdfCurrency(summary.gstCollected),
      sub: `Returns: ${formatPdfCurrency(summary.totalReturns)}`,
      color: [29, 78, 216] as [number, number, number],
    },
    {
      label: 'CASH + UPI RECEIVED',
      value: formatPdfCurrency(round2(summary.cashColl + summary.upiColl)),
      sub: `Cash ${formatPdfCurrency(summary.cashColl)}`,
      color: [5, 150, 105] as [number, number, number],
    },
    {
      label: 'CREDIT / OUTSTANDING',
      value: formatPdfCurrency(summary.creditSales),
      sub: `Total Due: ${formatPdfCurrency(summary.outstandingTotal)}`,
      color: [185, 28, 28] as [number, number, number],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = 14 + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, kpiW, kpiH, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 2.5, cursorY + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(kpi.value, x + 2.5, cursorY + 10.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub, x + 2.5, cursorY + 14.2, { maxWidth: kpiW - 4 });
  });

  cursorY += kpiH + 7;

  // Section 1: Sales, GST & Collections Reconciliation
  const totalTaxable = round2(invoices.reduce((a, s) => a + s.taxableTotal, 0));
  const totalCgst = round2(invoices.reduce((a, s) => a + s.totalCgst, 0));
  const totalSgst = round2(invoices.reduce((a, s) => a + s.totalSgst, 0));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Sales, GST & Collection Reconciliation', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 2.5,
    head: [['Accounting Particulars', 'Amount (INR)', 'Collection / Settlement Mode', 'Amount (INR)']],
    body: [
      ['Gross Sales (Before Discounts)', formatPdfCurrency(summary.grossSales), 'Cash Collections', formatPdfCurrency(summary.cashColl)],
      ['Less: Item & Bill Discounts', `-${formatPdfCurrency(summary.totalDiscounts)}`, 'UPI / Digital Collections', formatPdfCurrency(summary.upiColl)],
      ['Taxable Sales Value', formatPdfCurrency(totalTaxable), 'Credit Sales (Period)', formatPdfCurrency(summary.creditSales)],
      ['CGST + SGST (Billed)', `${formatPdfCurrency(totalCgst)} + ${formatPdfCurrency(totalSgst)}`, 'Total Active Customer Dues', formatPdfCurrency(summary.outstandingTotal)],
      ['Less: Sales Returns / Refunds', `-${formatPdfCurrency(summary.totalReturns)}`, 'Net GST Payable (After Returns)', formatPdfCurrency(summary.gstCollected)],
      ['NET BILLED SALES (AFTER RETURNS)', formatPdfCurrency(summary.netSales), 'Total Invoices / Units Sold', `${summary.totalInvoices} Bills / ${summary.totalQty} Units`],
    ],
    styles: { fontSize: 8, cellPadding: 2.3, textColor: [30, 41, 59] },
    headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 5) {
        data.cell.styles.fillColor = [236, 253, 245];
        data.cell.styles.textColor = [6, 95, 70];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 45) + 7;
  if (cursorY > pageHeight - 45) {
    doc.addPage();
    cursorY = 18;
  }

  // Section 2: Active Breakdown Schedule
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`2. ${breakdownTitle} Breakdown`, 14, cursorY);

  const totalBreakdownCount = breakdownRows.reduce((a, r) => a + r.count, 0);
  const totalBreakdownQty = breakdownRows.reduce((a, r) => a + r.qty, 0);
  const totalBreakdownNet = round2(breakdownRows.reduce((a, r) => a + r.net, 0));

  const breakdownHead = isOutstandingBreakdown
    ? [['#', breakdownColumnLabel, 'Bills', 'Balance Due (INR)']]
    : [['#', breakdownColumnLabel, 'Bills / Lines', 'Qty Sold', 'Total Sales (INR)']];

  const breakdownBody =
    breakdownRows.length > 0
      ? [
          ...breakdownRows.map((r, idx) =>
            isOutstandingBreakdown
              ? [idx + 1, r.label, r.count, formatPdfCurrency(r.net)]
              : [idx + 1, r.label, r.count, r.qty, formatPdfCurrency(r.net)]
          ),
          isOutstandingBreakdown
            ? ['', 'TOTAL', totalBreakdownCount, formatPdfCurrency(totalBreakdownNet)]
            : ['', 'TOTAL', totalBreakdownCount, totalBreakdownQty, formatPdfCurrency(totalBreakdownNet)],
        ]
      : [
          isOutstandingBreakdown
            ? ['-', 'No outstanding customer balances.', '-', '-']
            : ['-', 'No sales records found for the selected period.', '-', '-', '-'],
        ];

  autoTable(doc, {
    startY: cursorY + 2.5,
    head: breakdownHead,
    body: breakdownBody,
    styles: { fontSize: 7.8, cellPadding: 2.1, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: isOutstandingBreakdown
      ? {
          0: { cellWidth: 10 },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        }
      : {
          0: { cellWidth: 10 },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
        },
    didParseCell: (data) => {
      if (
        breakdownRows.length > 0 &&
        data.section === 'body' &&
        data.row.index === breakdownRows.length
      ) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 45) + 7;

  // Section 3: Sales Invoice Register for Audit Trail
  if (invoices.length > 0) {
    if (cursorY > pageHeight - 45) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`3. Sales Invoice Register (${invoices.length} Invoices)`, 14, cursorY);

    const invTaxableSum = round2(invoices.reduce((a, s) => a + s.taxableTotal, 0));
    const invGstSum = round2(invoices.reduce((a, s) => a + s.totalCgst + s.totalSgst, 0));
    const invGrandSum = round2(invoices.reduce((a, s) => a + s.grandTotal, 0));
    const invDueSum = round2(invoices.reduce((a, s) => a + s.balanceDue, 0));

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [['#', 'Invoice #', 'Date', 'Customer', 'Mode', 'Taxable', 'GST', 'Total', 'Due']],
      body: [
        ...invoices.map((s, idx) => [
          idx + 1,
          s.invoiceNumber,
          formatDateShort(s.invoiceDate),
          s.customerName,
          s.paymentMode,
          s.taxableTotal.toFixed(2),
          round2(s.totalCgst + s.totalSgst).toFixed(2),
          s.grandTotal.toFixed(2),
          s.balanceDue > 0 ? s.balanceDue.toFixed(2) : '-',
        ]),
        [
          '',
          'TOTAL',
          '',
          `${invoices.length} Invoices`,
          '',
          invTaxableSum.toFixed(2),
          invGstSum.toFixed(2),
          invGrandSum.toFixed(2),
          invDueSum > 0 ? invDueSum.toFixed(2) : '-',
        ],
      ],
      styles: { fontSize: 7.3, cellPadding: 1.9, textColor: [30, 41, 59] },
      headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 8 },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right', fontStyle: 'bold' },
        8: { halign: 'right' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === invoices.length) {
          data.cell.styles.fillColor = [236, 253, 245];
          data.cell.styles.textColor = [6, 95, 70];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    cursorY = getLastAutoTableY(doc, cursorY + 45);
  }

  drawAccountingSignOff(doc, preparedBy, cursorY);
  stampAccountingFooters(doc, shop?.shopName || 'Clinic', 'Sales & Collections Accounting Report');

  doc.save(
    `${sanitizePdfFileName(shop?.shopName || 'SK_Vet')}_Sales_Report_${startISO}_to_${endISO}.pdf`
  );
}

export interface ProfitLossPdfParams {
  shop: Shop | null;
  preparedBy: string;
  periodLabel: string;
  startISO: string;
  endISO: string;
  invoiceCount: number;
  statement: {
    grossTaxableSales: number;
    taxableReturns: number;
    netSales: number;
    netCogs: number;
    grossProfit: number;
    grossMarginPct: number;
    totalOperatingExpenses: number;
    totalOtherIncome: number;
    netProfit: number;
    netMarginPct: number;
    stockValuationCost: number;
    stockValuationSelling: number;
  };
  categories: {
    label: string;
    qty: number;
    netSales: number;
    cogs: number;
    profit: number;
  }[];
  products: {
    label: string;
    qty: number;
    netSales: number;
    cogs: number;
    profit: number;
  }[];
  expenses: ExpenseEntry[];
}

export function downloadProfitLossAccountingPDF(params: ProfitLossPdfParams) {
  const {
    shop,
    preparedBy,
    periodLabel,
    startISO,
    endISO,
    invoiceCount,
    statement,
    categories,
    products,
    expenses,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const accent: [number, number, number] = [91, 33, 182]; // Deep Accounting Violet

  let cursorY = drawAccountingLetterhead(
    doc,
    shop,
    'STATEMENT OF PROFIT & LOSS',
    `Period: ${formatDateShort(startISO)} to ${formatDateShort(endISO)} (${periodLabel})`,
    `Batch-Wise COGS · Excl. GST  |  Prepared By: ${preparedBy || 'Admin'}`,
    accent
  );

  // Executive KPI Strip (4 tiles)
  const kpiH = 16;
  const kpiGap = 3;
  const kpiW = (pageWidth - 28 - kpiGap * 3) / 4;
  const isProfit = statement.netProfit >= 0;

  const kpis = [
    {
      label: 'NET SALES (EXCL. GST)',
      value: formatPdfCurrency(statement.netSales),
      sub: `${invoiceCount} GST invoices`,
      color: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'GROSS PROFIT',
      value: formatPdfCurrency(statement.grossProfit),
      sub: `Gross Margin: ${statement.grossMarginPct}%`,
      color: [15, 118, 110] as [number, number, number],
    },
    {
      label: 'OPERATING EXPENSES',
      value: formatPdfCurrency(statement.totalOperatingExpenses),
      sub: `Other Income: ${formatPdfCurrency(statement.totalOtherIncome)}`,
      color: [180, 83, 9] as [number, number, number],
    },
    {
      label: isProfit ? 'NET PROFIT' : 'NET LOSS',
      value: formatPdfCurrency(statement.netProfit),
      sub: `Net Margin: ${statement.netMarginPct}%`,
      color: isProfit
        ? ([5, 150, 105] as [number, number, number])
        : ([190, 18, 60] as [number, number, number]),
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = 14 + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, kpiW, kpiH, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 2.5, cursorY + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(kpi.value, x + 2.5, cursorY + 10.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub, x + 2.5, cursorY + 14.2, { maxWidth: kpiW - 4 });
  });

  cursorY += kpiH + 7;

  // Section 1: Formal Profit & Loss Statement
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Profit & Loss Statement (Income Statement)', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 2.5,
    head: [['Particulars', 'Notes / Basis', 'Amount (INR)']],
    body: [
      ['Gross Taxable Sales Revenue', 'Excl. CGST & SGST', formatPdfCurrency(statement.grossTaxableSales)],
      ['Less: Sales Returns (Taxable)', 'Reversed invoices / refunds', `-${formatPdfCurrency(statement.taxableReturns)}`],
      ['A. Net Revenue from Operations', `${invoiceCount} ${invoiceCount === 1 ? 'bill' : 'bills'} in period`, formatPdfCurrency(statement.netSales)],
      ['B. Less: Cost of Goods Sold (COGS)', 'Exact batch purchase cost', `-${formatPdfCurrency(statement.netCogs)}`],
      ['C. GROSS PROFIT (A - B)', `Gross Margin: ${statement.grossMarginPct}%`, formatPdfCurrency(statement.grossProfit)],
      ['D. Less: Operating Expenses', `${expenses.filter((e) => e.entryType === 'expense').length} ${expenses.filter((e) => e.entryType === 'expense').length === 1 ? 'expense entry' : 'expense entries'}`, `-${formatPdfCurrency(statement.totalOperatingExpenses)}`],
      ['E. Plus: Other Income', 'Consultation / misc. income', `+${formatPdfCurrency(statement.totalOtherIncome)}`],
      [
        isProfit ? 'NET PROFIT FOR THE PERIOD (C - D + E)' : 'NET LOSS FOR THE PERIOD (C - D + E)',
        `Net Margin: ${statement.netMarginPct}%`,
        formatPdfCurrency(statement.netProfit),
      ],
      ['Memo: Closing Stock Valuation (Cost)', 'Current on-hand batches at purchase rate', formatPdfCurrency(statement.stockValuationCost)],
      ['Memo: Closing Stock Valuation (Retail)', 'Estimated selling value of current stock', formatPdfCurrency(statement.stockValuationSelling)],
    ],
    styles: { fontSize: 8.2, cellPadding: 2.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      2: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      if (data.row.index === 2 || data.row.index === 4) {
        data.cell.styles.fillColor = [245, 243, 255];
        data.cell.styles.fontStyle = 'bold';
      }
      if (data.row.index === 7) {
        data.cell.styles.fillColor = isProfit ? [236, 253, 245] : [255, 241, 242];
        data.cell.styles.textColor = isProfit ? [6, 95, 70] : [159, 18, 57];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 8.8;
      }
      if (data.row.index >= 8) {
        data.cell.styles.textColor = [71, 85, 105];
      }
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 70) + 7;

  // Section 2: Category-wise Profitability Schedule
  if (categories.length > 0) {
    if (cursorY > pageHeight - 45) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Category-wise Profitability Schedule', 14, cursorY);

    const catQty = categories.reduce((a, c) => a + c.qty, 0);
    const catSales = round2(categories.reduce((a, c) => a + c.netSales, 0));
    const catCogs = round2(categories.reduce((a, c) => a + c.cogs, 0));
    const catProfit = round2(categories.reduce((a, c) => a + c.profit, 0));
    const catMargin = catSales > 0 ? round2((catProfit / catSales) * 100) : 0;

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [['Category', 'Qty', 'Net Sales', 'Batch COGS', 'Gross Profit', 'Margin %']],
      body: [
        ...categories.map((c) => [
          c.label,
          c.qty,
          formatPdfCurrency(c.netSales),
          formatPdfCurrency(c.cogs),
          formatPdfCurrency(c.profit),
          `${c.netSales > 0 ? round2((c.profit / c.netSales) * 100) : 0}%`,
        ]),
        [
          'TOTAL',
          catQty,
          formatPdfCurrency(catSales),
          formatPdfCurrency(catCogs),
          formatPdfCurrency(catProfit),
          `${catMargin}%`,
        ],
      ],
      styles: { fontSize: 7.8, cellPadding: 2.1, textColor: [30, 41, 59] },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === categories.length) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    cursorY = getLastAutoTableY(doc, cursorY + 45) + 7;
  }

  // Section 3: Top Products Profitability Schedule
  if (products.length > 0) {
    if (cursorY > pageHeight - 45) {
      doc.addPage();
      cursorY = 18;
    }

    const topProducts = products.slice(0, 25);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `3. Product-wise Profitability Schedule${
        products.length > 25 ? ` (Top 25 of ${products.length})` : ''
      }`,
      14,
      cursorY
    );

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [['#', 'Product / Medicine', 'Qty', 'Net Sales', 'Batch COGS', 'Gross Profit', 'Margin %']],
      body: topProducts.map((p, idx) => [
        idx + 1,
        p.label,
        p.qty,
        formatPdfCurrency(p.netSales),
        formatPdfCurrency(p.cogs),
        formatPdfCurrency(p.profit),
        `${p.netSales > 0 ? round2((p.profit / p.netSales) * 100) : 0}%`,
      ]),
      styles: { fontSize: 7.4, cellPadding: 1.9, textColor: [30, 41, 59] },
      headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 8 },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right' },
      },
    });

    cursorY = getLastAutoTableY(doc, cursorY + 45) + 7;
  }

  // Section 4: Operating Expenses & Other Income Ledger
  if (cursorY > pageHeight - 45) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Operating Expenses & Other Income Schedule', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 2.5,
    head: [['Date', 'Type', 'Category', 'Description', 'Mode', 'Amount (INR)']],
    body:
      expenses.length > 0
        ? expenses.map((e) => [
            formatDateShort(e.date),
            e.entryType === 'other_income' ? 'Other Income' : 'Expense',
            e.category,
            e.description || '-',
            e.paymentMode,
            `${e.entryType === 'other_income' ? '+' : '-'}${formatPdfCurrency(e.amount)}`,
          ])
        : [['-', '-', 'No operating expense or other income entries recorded for this period.', '-', '-', '-']],
    styles: { fontSize: 7.6, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 35);

  drawAccountingSignOff(doc, preparedBy, cursorY);
  stampAccountingFooters(doc, shop?.shopName || 'Clinic', 'Profit & Loss Accounting Statement');

  doc.save(
    `${sanitizePdfFileName(shop?.shopName || 'SK_Vet')}_Profit_Loss_Statement_${startISO}_to_${endISO}.pdf`
  );
}
