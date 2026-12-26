import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  type Project,
  type SnagRecord,
  type SnagPhoto,
  type Organisation,
  type LocationNode,
  type SignoffRecord,
  formatDateGB,
  isSnagOverdue,
  getStatusLabel,
  getFormStatusCode,
} from '../types.ts';

async function loadImageAsBase64(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width || 640;
      canvas.height = img.height || 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(null);
      ctx.drawImage(img, 0, 0);
      try {
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function generateGraphitePdfReport(params: {
  project: Project;
  snags: SnagRecord[];
  photos: SnagPhoto[];
  organisations: Organisation[];
  locations: LocationNode[];
  signoffs: SignoffRecord[];
  includePhotos: boolean;
  disciplineFilter: string;
  inspectorName?: string;
  inspectorSignatureUrl?: string | null;
}) {
  const {
    project,
    snags,
    photos,
    organisations,
    locations,
    signoffs,
    includePhotos,
    disciplineFilter,
    inspectorName,
    inspectorSignatureUrl,
  } = params;

  // A4 Landscape (297mm x 210mm)
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const orgMap = new Map(organisations.map((o) => [o.id, o.name]));
  const locMap = new Map(locations.map((l) => [l.id, l.name]));
  const generatedDate = formatDateGB(new Date());

  const drawGraphiteHeader = (subtitle?: string) => {
    // Top Orange Accent Bar (#CF641F)
    doc.setFillColor(207, 100, 31);
    doc.rect(12, 10, 273, 3, 'F');

    // Dark Graphite Title Area
    doc.setTextColor(43, 46, 51);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('SNAGGING & DE-SNAGGING REPORT', 12, 21);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 105, 112);
    const formRef =
      disciplineFilter === 'civil'
        ? 'Form Ref: GI-QA-F-SNG-01 (Civil)'
        : disciplineFilter === 'mep'
        ? 'Form Ref: GI-QA-F-SNG-02 (MEP)'
        : 'Form Ref: GI-QA-F-SNG-01 (Civil) & GI-QA-F-SNG-02 (MEP)';
    doc.text(`${formRef}${subtitle ? `  ·  ${subtitle}` : ''}`, 12, 26);

    // Top-right GRAPHITE Logo Box
    doc.setFillColor(207, 100, 31);
    doc.roundedRect(243, 15, 42, 10, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('GRAPHITE', 264, 21.5, { align: 'center', charSpace: 1.5 });
  };

  drawGraphiteHeader();

  // 1. Project Details Table
  const mainContractorName = project.mainContractorOrgId
    ? orgMap.get(project.mainContractorOrgId) || 'Main Contractor'
    : 'Main Contractor';

  autoTable(doc, {
    startY: 30,
    margin: { left: 12, right: 12 },
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2,
      textColor: [43, 46, 51],
      lineColor: [215, 215, 215],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [43, 46, 51],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    body: [
      [
        { content: 'Project Name:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        project.name,
        { content: 'Client:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        project.client,
        { content: 'Contract No:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        project.contractNo,
      ],
      [
        { content: 'Main Contractor:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        mainContractorName,
        { content: 'Consultant:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        project.consultant,
        { content: 'Handover Date:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        formatDateGB(project.handoverDate),
      ],
    ],
  });

  // 2. Summary by Category Table (Raised, Closed, Awaiting, Open, Overdue, Total + Closure Rate)
  const calcCatStats = (catFilter?: 'A' | 'B' | 'C') => {
    const subset = catFilter ? snags.filter((s) => s.category === catFilter) : snags;
    const raised = subset.length;
    const closed = subset.filter((s) => s.status === 'closed').length;
    const awaiting = subset.filter((s) => s.status === 'rectified').length;
    const open = subset.filter((s) => s.status === 'open' || s.status === 'rejected').length;
    const overdue = subset.filter((s) => isSnagOverdue(s)).length;
    const rate = raised > 0 ? `${Math.round((closed / raised) * 100)}%` : '0%';
    return [raised, closed, awaiting, open, overdue, rate];
  };

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 4,
    margin: { left: 12, right: 12 },
    theme: 'grid',
    head: [
      [
        'Category Breakdown',
        'Total Raised',
        'Closed (C)',
        'Awaiting Verification',
        'Open (incl. Reopened)',
        'Overdue',
        'Closure Rate',
      ],
    ],
    body: [
      ['Category A (Critical · ' + project.catDays.A + 'd)', ...calcCatStats('A')],
      ['Category B (Major · ' + project.catDays.B + 'd)', ...calcCatStats('B')],
      ['Category C (Minor · ' + project.catDays.C + 'd)', ...calcCatStats('C')],
      ['TOTAL ALL CATEGORIES', ...calcCatStats()],
    ],
    styles: {
      fontSize: 7.5,
      cellPadding: 1.8,
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold' },
    },
    headStyles: {
      fillColor: [43, 46, 51],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === 3) {
        data.cell.styles.fillColor = [244, 243, 241];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // 3. Register Table
  const registerBody = snags.map((s) => {
    const bldg = s.buildingId ? locMap.get(s.buildingId) || '' : '';
    const lvl = s.levelId ? locMap.get(s.levelId) || '' : '';
    const locText = [bldg, lvl, s.area, s.grid ? `Grid ${s.grid}` : ''].filter(Boolean).join(' / ');
    const overdue = isSnagOverdue(s);
    const targetLabel = `${formatDateGB(s.targetDate)}${overdue ? ' [OVERDUE]' : ''}`;
    const orgName = s.actionByOrgId ? orgMap.get(s.actionByOrgId) || '—' : '—';

    return [
      s.no,
      locText || '—',
      s.tradeCode,
      s.description,
      s.category,
      orgName,
      targetLabel,
      getStatusLabel(s.status),
      s.actionTaken || (s.rejectionRemark ? `Rejected: ${s.rejectionRemark}` : '—'),
      s.createdByName || '—',
    ];
  });

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: 12, right: 12, bottom: 18 },
    theme: 'grid',
    head: [
      [
        'No',
        'Location',
        'Trade',
        'Description',
        'Cat',
        'Action By',
        'Target (+OVERDUE)',
        'Status',
        'Contractor Action',
        'Raised By',
      ],
    ],
    body: registerBody,
    styles: {
      fontSize: 7.2,
      cellPadding: 1.8,
      textColor: [43, 46, 51],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [207, 100, 31],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 16, fontStyle: 'bold' },
      1: { cellWidth: 34 },
      2: { cellWidth: 13, halign: 'center' },
      3: { cellWidth: 66 },
      4: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 28 },
      6: { cellWidth: 26 },
      7: { cellWidth: 25 },
      8: { cellWidth: 35 },
      9: { cellWidth: 20 },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 4) {
        const cat = String(data.cell.raw);
        data.cell.styles.textColor = [255, 255, 255];
        if (cat === 'A') data.cell.styles.fillColor = [179, 38, 30]; // #B3261E
        else if (cat === 'B') data.cell.styles.fillColor = [207, 100, 31]; // #CF641F
        else data.cell.styles.fillColor = [126, 132, 139]; // #7E848B
      }
      if (data.section === 'body' && data.column.index === 6) {
        if (String(data.cell.raw).includes('OVERDUE')) {
          data.cell.styles.textColor = [179, 38, 30];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  // 4. Photo Pages (2 snags per page, BEFORE (red label) and AFTER (green label) side by side)
  if (includePhotos && snags.length > 0) {
    for (let i = 0; i < snags.length; i += 2) {
      doc.addPage('a4', 'landscape');
      drawGraphiteHeader('Photographic Evidence Appendix (Before & After Comparison)');

      const pair = snags.slice(i, i + 2);
      for (let idx = 0; idx < pair.length; idx++) {
        const s = pair[idx];
        const yTop = idx === 0 ? 32 : 116;

        // Snag Header Bar
        doc.setFillColor(43, 46, 51);
        doc.rect(12, yTop, 273, 7, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        const bldg = s.buildingId ? locMap.get(s.buildingId) || '' : '';
        const lvl = s.levelId ? locMap.get(s.levelId) || '' : '';
        doc.text(
          `${s.no}  |  Cat. ${s.category}  |  Trade: ${s.tradeCode}  |  ${[bldg, lvl, s.area].filter(Boolean).join(' > ')}  |  Status: ${getStatusLabel(s.status)}`,
          15,
          yTop + 4.8
        );

        // Description & Contractor Action strip
        doc.setTextColor(43, 46, 51);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.text(`Defect: ${s.description.slice(0, 145)}`, 12, yTop + 11.5);
        doc.text(
          `Action Taken: ${(s.actionTaken || 'Pending contractor rectification').slice(0, 145)}`,
          12,
          yTop + 15.5
        );

        // BEFORE Label (Red #B3261E)
        doc.setFillColor(179, 38, 30);
        doc.rect(12, yTop + 18, 132, 5.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text('BEFORE (DEFECT RECORDED)', 15, yTop + 21.8);

        // AFTER Label (Green #2E7D32)
        doc.setFillColor(46, 125, 50);
        doc.rect(153, yTop + 18, 132, 5.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.text('AFTER (RECTIFICATION EVIDENCE)', 156, yTop + 21.8);

        // Boxes
        doc.setDrawColor(210, 210, 210);
        doc.rect(12, yTop + 23.5, 132, 54);
        doc.rect(153, yTop + 23.5, 132, 54);

        const beforePhoto = photos.find((p) => p.snagId === s.id && p.stage === 'before');
        const afterPhoto = photos.find((p) => p.snagId === s.id && p.stage === 'after');

        if (beforePhoto) {
          const b64 = await loadImageAsBase64(beforePhoto.storagePath);
          if (b64) {
            doc.addImage(b64, 'JPEG', 14, yTop + 25, 128, 51);
          }
        } else {
          doc.setTextColor(140, 140, 140);
          doc.text('No Before Photo Attached', 78, yTop + 50, { align: 'center' });
        }

        if (afterPhoto) {
          const b64 = await loadImageAsBase64(afterPhoto.storagePath);
          if (b64) {
            doc.addImage(b64, 'JPEG', 155, yTop + 25, 128, 51);
          }
        } else {
          doc.setTextColor(140, 140, 140);
          doc.text('Awaiting Contractor After Photo', 219, yTop + 50, { align: 'center' });
        }
      }
    }
  }

  // 5. Digital Sign-Off Signatures Page (always includes saved Inspector signature automatically)
  const latestConsultantSignoff = [...signoffs]
    .reverse()
    .find((s) => s.role === 'consultant_insp' && s.signatureImagePath);
  const autoInspectorSig =
    inspectorSignatureUrl || latestConsultantSignoff?.signatureImagePath || null;
  const autoInspectorName =
    inspectorName?.trim() || latestConsultantSignoff?.signerName || 'Consultant Inspector';

  if (signoffs.length > 0 || autoInspectorSig) {
    doc.addPage('a4', 'landscape');
    drawGraphiteHeader('Digital Inspection Sign-Off Register');

    // Visual 4-role signature boxes with actual signature images
    const roles = [
      { key: 'contractor_rep', title: 'Contractor Representative' },
      { key: 'consultant_insp', title: 'Consultant Inspector' },
      { key: 'resident_engineer', title: 'Resident Engineer' },
      { key: 'client_rep', title: 'Client Representative' },
    ];

    for (let idx = 0; idx < roles.length; idx++) {
      const r = roles[idx];
      const x = 12 + idx * 69.5;
      const y = 33;
      const w = 64.5;
      const h = 44;

      doc.setDrawColor(195, 195, 195);
      doc.setFillColor(252, 252, 252);
      doc.roundedRect(x, y, w, h, 1, 1, 'FD');

      doc.setFillColor(43, 46, 51);
      doc.rect(x, y, w, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(r.title, x + w / 2, y + 4.7, { align: 'center' });

      const matched = [...signoffs].reverse().find((s) => s.role === r.key);
      const isAutoInspector = r.key === 'consultant_insp' && !matched && !!autoInspectorSig;
      const sigData = isAutoInspector
        ? autoInspectorSig
        : matched?.signatureImagePath || (r.key === 'consultant_insp' ? autoInspectorSig : null);
      const displayName = isAutoInspector
        ? autoInspectorName
        : matched?.signerName || (r.key === 'consultant_insp' && autoInspectorSig ? autoInspectorName : '');
      const displayDate = matched ? formatDateGB(matched.signedAt) : generatedDate;

      if (sigData) {
        const b64 = sigData.startsWith('data:image/')
          ? sigData
          : await loadImageAsBase64(sigData);
        if (b64) {
          const imgFormat = b64.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
          try {
            doc.addImage(b64, imgFormat, x + 5, y + 9.5, w - 10, 19);
          } catch {
            // Skip image if unreadable
          }
        }
        doc.setDrawColor(215, 215, 215);
        doc.line(x + 4, y + 30.5, x + w - 4, y + 30.5);
        doc.setTextColor(43, 46, 51);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text(displayName.slice(0, 30), x + 4, y + 35.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 105, 112);
        doc.text(`Date: ${displayDate}`, x + 4, y + 40);
      } else {
        doc.setTextColor(150, 150, 150);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.text('Awaiting Signature', x + w / 2, y + 24, { align: 'center' });
      }
    }

    if (signoffs.length > 0) {
      const signoffRows = signoffs.map((sg) => [
        sg.stage === 'joint_snagging' ? 'Joint Snagging Walk' : 'De-Snagging Verification',
        sg.areaName,
        sg.role.replace(/_/g, ' ').toUpperCase(),
        sg.signerName,
        formatDateGB(sg.signedAt),
        sg.notes || 'Signed digitally on screen',
      ]);

      autoTable(doc, {
        startY: 84,
        margin: { left: 12, right: 12, bottom: 18 },
        head: [['Inspection Round', 'Area / Location', 'Signatory Role', 'Name', 'Date Signed', 'Notes']],
        body: signoffRows,
        styles: { fontSize: 8, cellPadding: 2.5 },
        headStyles: { fillColor: [43, 46, 51], textColor: [255, 255, 255] },
      });
    }
  }

  // 6. Add Footer to Every Page: "GRAPHITE INTERNATIONAL LLC | project | generated date | Page x of y"
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(207, 100, 31);
    doc.line(12, 198, 285, 198);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 95, 102);
    doc.text(
      `GRAPHITE INTERNATIONAL LLC  |  ${project.name}  |  Generated ${generatedDate}`,
      12,
      203
    );
    doc.text(`Page ${p} of ${totalPages}`, 285, 203, { align: 'right' });
  }

  const cleanProject = project.name.replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Graphite_SnagTrack_${cleanProject}_${generatedDate.replace(/\s+/g, '_')}.pdf`);
}

export function generateAreaHandoverCertificatePdf(params: {
  project: Project;
  areaName: string;
  areaSnags: SnagRecord[];
  signoffs: SignoffRecord[];
  inspectorName?: string;
  inspectorSignatureUrl?: string | null;
}) {
  const { project, areaName, areaSnags, signoffs, inspectorName, inspectorSignatureUrl } = params;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  // Border frame
  doc.setDrawColor(207, 100, 31);
  doc.setLineWidth(1.2);
  doc.rect(10, 10, 277, 190);
  doc.setDrawColor(43, 46, 51);
  doc.setLineWidth(0.3);
  doc.rect(13, 13, 271, 184);

  // Header
  doc.setFillColor(207, 100, 31);
  doc.roundedRect(126, 20, 45, 11, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('GRAPHITE', 148.5, 27, { align: 'center', charSpace: 1.5 });

  doc.setTextColor(43, 46, 51);
  doc.setFontSize(18);
  doc.text('AREA DE-SNAGGING & HANDOVER CLEARANCE CERTIFICATE', 148.5, 44, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    'Issued by Graphite International LLC (Construction Supervision Consultant, Dubai, UAE)',
    148.5,
    51,
    { align: 'center' }
  );

  const catACount = areaSnags.filter((s) => s.category === 'A').length;
  const catBCount = areaSnags.filter((s) => s.category === 'B').length;
  const catCCount = areaSnags.filter((s) => s.category === 'C').length;

  autoTable(doc, {
    startY: 58,
    margin: { left: 28, right: 28 },
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 3 },
    body: [
      [
        { content: 'Project:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        project.name,
        { content: 'Contract No:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        project.contractNo,
      ],
      [
        { content: 'Certified Area / Zone:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        areaName,
        { content: 'Certificate Date:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        formatDateGB(new Date()),
      ],
      [
        { content: 'Category A Snags Closed:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        `${catACount} / ${catACount} (100% Closed)`,
        { content: 'Category B Snags Closed:', styles: { fontStyle: 'bold', fillColor: [251, 239, 230] } },
        `${catBCount} / ${catBCount} (100% Closed)`,
      ],
    ],
  });

  doc.setFontSize(9.5);
  doc.setTextColor(43, 46, 51);
  doc.text(
    `This certifies that all Category A (Critical) and Category B (Major) snags recorded within "${areaName}" (${areaSnags.length} total items, including ${catCCount} Category C items) have been inspected, verified, and closed in accordance with Contract "${project.contractNo}".`,
    28,
    112,
    { maxWidth: 241 }
  );

  // 4-Role Sign-off boxes at bottom
  const roles = [
    { key: 'contractor_rep', title: 'Contractor Representative' },
    { key: 'consultant_insp', title: 'Consultant Inspector' },
    { key: 'resident_engineer', title: 'Resident Engineer' },
    { key: 'client_rep', title: 'Client Representative' },
  ];

  roles.forEach((r, idx) => {
    const x = 24 + idx * 63;
    const y = 132;
    doc.setDrawColor(190, 190, 190);
    doc.rect(x, y, 57, 45);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(r.title, x + 3, y + 6);

    const matched = [...signoffs].reverse().find((s) => s.role === r.key);
    const useAutoInspector =
      r.key === 'consultant_insp' && !matched && !!inspectorSignatureUrl;
    if (matched) {
      doc.setFont('helvetica', 'normal');
      doc.text(`Signed: ${matched.signerName}`, x + 3, y + 34);
      doc.text(`Date: ${formatDateGB(matched.signedAt)}`, x + 3, y + 40);
      const sigImg =
        matched.signatureImagePath ||
        (r.key === 'consultant_insp' ? inspectorSignatureUrl : null);
      if (sigImg?.startsWith('data:image/')) {
        try {
          const fmt = sigImg.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
          doc.addImage(sigImg, fmt, x + 4, y + 10, 48, 18);
        } catch {
          // ignore
        }
      }
    } else if (useAutoInspector && inspectorSignatureUrl) {
      doc.setFont('helvetica', 'normal');
      doc.text(`Signed: ${inspectorName || 'Consultant Inspector'}`, x + 3, y + 34);
      doc.text(`Date: ${formatDateGB(new Date())}`, x + 3, y + 40);
      if (inspectorSignatureUrl.startsWith('data:image/')) {
        try {
          const fmt = inspectorSignatureUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
          doc.addImage(inspectorSignatureUrl, fmt, x + 4, y + 10, 48, 18);
        } catch {
          // ignore
        }
      }
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(140, 140, 140);
      doc.text('Awaiting Digital Signature', x + 3, y + 25);
      doc.setTextColor(43, 46, 51);
    }
  });

  doc.setFontSize(7.5);
  doc.setTextColor(90, 95, 102);
  doc.text(
    `GRAPHITE INTERNATIONAL LLC  |  ${project.name}  |  Generated ${formatDateGB(new Date())}  |  Page 1 of 1`,
    148.5,
    194,
    { align: 'center' }
  );

  doc.save(`Handover_Certificate_${areaName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
}

/**
 * Excel Export of the Snag Register matching exact form columns:
 * No, Location/Room/Grid, Trade Code, Description, Photo Ref, Cat, Action By,
 * Target Date, Contractor Action Taken, Date Rectified, Verified By,
 * Verification Date, Status O/C/R, Overdue
 */
export function exportSnagRegisterToExcel(params: {
  project: Project;
  snags: SnagRecord[];
  photos: SnagPhoto[];
  organisations: Organisation[];
  locations: LocationNode[];
}) {
  const { project, snags, photos, organisations, locations } = params;
  const orgMap = new Map(organisations.map((o) => [o.id, o.name]));
  const locMap = new Map(locations.map((l) => [l.id, l.name]));

  const rows = snags.map((s) => {
    const bldg = s.buildingId ? locMap.get(s.buildingId) || '' : '';
    const lvl = s.levelId ? locMap.get(s.levelId) || '' : '';
    const locRoomGrid = [bldg, lvl, s.area, s.grid ? `Grid ${s.grid}` : '']
      .filter(Boolean)
      .join(' / ');

    const snagPhotosList = photos.filter((p) => p.snagId === s.id);
    const beforeCount = snagPhotosList.filter((p) => p.stage === 'before').length;
    const afterCount = snagPhotosList.filter((p) => p.stage === 'after').length;
    const photoRef = `${s.no}-B(${beforeCount})/A(${afterCount})`;

    const actionBy = s.actionByOrgId ? orgMap.get(s.actionByOrgId) || '—' : '—';
    const overdue = isSnagOverdue(s) ? 'YES' : 'NO';

    return {
      No: s.no,
      'Location/Room/Grid': locRoomGrid || '—',
      'Trade Code': s.tradeCode,
      Description: s.description,
      'Photo Ref': photoRef,
      Cat: s.category,
      'Action By': actionBy,
      'Target Date': formatDateGB(s.targetDate),
      'Contractor Action Taken': s.actionTaken || '',
      'Date Rectified': s.rectifiedAt ? formatDateGB(s.rectifiedAt) : '',
      'Verified By': s.verifiedByName || '',
      'Verification Date': s.closedAt ? formatDateGB(s.closedAt) : '',
      'Status O/C/R': getFormStatusCode(s.status),
      Overdue: overdue,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [
      'No',
      'Location/Room/Grid',
      'Trade Code',
      'Description',
      'Photo Ref',
      'Cat',
      'Action By',
      'Target Date',
      'Contractor Action Taken',
      'Date Rectified',
      'Verified By',
      'Verification Date',
      'Status O/C/R',
      'Overdue',
    ],
  });

  // Set readable column widths
  worksheet['!cols'] = [
    { wch: 11 },
    { wch: 34 },
    { wch: 12 },
    { wch: 52 },
    { wch: 18 },
    { wch: 6 },
    { wch: 28 },
    { wch: 14 },
    { wch: 42 },
    { wch: 14 },
    { wch: 22 },
    { wch: 15 },
    { wch: 12 },
    { wch: 10 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Snag Register');
  const cleanName = project.name.replace(/[^a-zA-Z0-9]/g, '_');
  XLSX.writeFile(workbook, `GI_QA_F_SNG_Register_${cleanName}.xlsx`);
}

export function downloadSampleLocationsExcel() {
  const sampleRows = [
    { Building: 'Main Academic Block', Level: 'Second Floor — Senior Wing', Area: 'Physics Laboratory 202' },
    { Building: 'Main Academic Block', Level: 'Second Floor — Senior Wing', Area: 'Library & Media Resource Centre' },
    { Building: 'Sports & Auditorium Complex', Level: 'First Floor — Balcony & Control', Area: 'AV Control Room' },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Locations');
  XLSX.writeFile(wb, 'Graphite_Locations_Import_Template.xlsx');
}

export async function parseLocationsExcelFile(
  file: File
): Promise<{ building: string; level: string; area: string }[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rawRows: any[] = XLSX.utils.sheet_to_json(sheet);

  return rawRows
    .map((r) => ({
      building: String(r.Building || r.building || r.BUILDING || '').trim(),
      level: String(r.Level || r.level || r.LEVEL || '').trim(),
      area: String(r.Area || r.area || r.AREA || '').trim(),
    }))
    .filter((r) => r.building.length > 0);
}
