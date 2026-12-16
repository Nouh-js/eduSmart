import fs from 'node:fs';
import PDFDocument from 'pdfkit';

const DEJAVU_REGULAR_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
const DEJAVU_BOLD_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

function decodeBase64Image(dataUrl: string | null | undefined): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!match) return null;
  try {
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 0 && buf.length <= 2_000_000) return buf;
  } catch {
    return null;
  }
  return null;
}

export interface AdministrativeDocumentPdfInput {
  school: {
    name: string;
    address: string;
    city: string;
    phone: string;
    contactEmail: string;
    logoUrl?: string | null;
  };
  document: {
    id: string;
    referenceCode: string;
    documentTypeLabel: string;
    title: string;
    renderedSubject: string;
    renderedBody: string;
    headerText: string | null;
    footerText: string | null;
    beneficiaryName: string;
    academicYearName: string | null;
    className: string | null;
    language: 'fr' | 'ar' | 'fr_ar';
    layoutStyle: 'institutionnel' | 'sobre' | 'bilingue';
    status: 'brouillon' | 'en_attente_validation' | 'valide' | 'rejete' | 'archive';
    showLogo: boolean;
    showSignatureBlock: boolean;
    signatureLabel: string | null;
    signatoryName: string | null;
    showStampPlaceholder: boolean;
    stampLabel: string | null;
    disclaimerText: string | null;
    currentVersion: number;
    validatedByName: string | null;
    validatedAt: string | null;
    createdAt: string;
  };
}

export function renderAdministrativeDocumentPdf(
  input: AdministrativeDocumentPdfInput
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      info: {
        Title: `${input.document.referenceCode} - ${input.document.title}`,
        Author: input.school.name,
        Subject: input.document.renderedSubject,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const hasUnicodeRegular = fs.existsSync(DEJAVU_REGULAR_PATH);
    const hasUnicodeBold = fs.existsSync(DEJAVU_BOLD_PATH);
    if (hasUnicodeRegular) {
      doc.registerFont('DocRegular', DEJAVU_REGULAR_PATH);
    }
    if (hasUnicodeBold) {
      doc.registerFont('DocBold', DEJAVU_BOLD_PATH);
    }

    const fontRegular = hasUnicodeRegular ? 'DocRegular' : 'Helvetica';
    const fontBold = hasUnicodeBold ? 'DocBold' : 'Helvetica-Bold';

    const { school, document: item } = input;
    const isInstitutional = item.layoutStyle !== 'sobre';
    const embeddedLogo = item.showLogo ? decodeBase64Image(school.logoUrl) : null;
    const isArabicDoc = item.language === 'ar';

    // 1. En-tête A4
    if (isInstitutional) {
      doc.rect(44, 42, 507, 74).fill('#0F172A');

      let titleX = 58;
      if (item.showLogo) {
        if (embeddedLogo) {
          try {
            doc.image(embeddedLogo, 56, 53, { fit: [48, 48] });
            titleX = 114;
          } catch {
            // fallback monogram
          }
        }
        if (titleX === 58) {
          const initials = school.name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() || '')
            .join('');
          doc.roundedRect(56, 55, 42, 42, 6).fill('#1E293B');
          doc
            .fillColor('#93C5FD')
            .font(fontBold)
            .fontSize(13)
            .text(initials || 'ED', 56, 69, { width: 42, align: 'center' });
          titleX = 110;
        }
      }

      doc
        .fillColor('#FFFFFF')
        .font(fontBold)
        .fontSize(14)
        .text(school.name, titleX, 53, { width: 260 });

      const contactLine =
        [school.address, school.city, school.phone, school.contactEmail]
          .filter(Boolean)
          .join(' · ') || 'Établissement scolaire';

      doc
        .fillColor('#CBD5E1')
        .font(fontRegular)
        .fontSize(8)
        .text(contactLine, titleX, 74, { width: 265 });

      doc
        .fillColor('#93C5FD')
        .font(fontBold)
        .fontSize(9.5)
        .text(item.documentTypeLabel.toUpperCase(), 382, 54, { width: 156, align: 'right' });

      doc
        .fillColor('#FFFFFF')
        .font(fontRegular)
        .fontSize(8.5)
        .text(`Réf. : ${item.referenceCode}`, 382, 71, { width: 156, align: 'right' });

      const dateLabel = new Date(item.validatedAt || item.createdAt).toLocaleDateString('fr-FR');
      doc
        .fillColor('#CBD5E1')
        .font(fontRegular)
        .fontSize(8)
        .text(`Émis le : ${dateLabel} · v${item.currentVersion}`, 382, 86, {
          width: 156,
          align: 'right',
        });
    } else {
      doc.fillColor('#0F172A').font(fontBold).fontSize(14).text(school.name, 44, 46, { width: 320 });
      doc
        .fillColor('#475569')
        .font(fontRegular)
        .fontSize(8.5)
        .text([school.address, school.city, school.phone].filter(Boolean).join(' · '), 44, 66, {
          width: 320,
        });
      doc
        .fillColor('#1E293B')
        .font(fontBold)
        .fontSize(9)
        .text(`Réf. ${item.referenceCode}`, 390, 48, { width: 161, align: 'right' });
      doc
        .fillColor('#64748B')
        .font(fontRegular)
        .fontSize(8)
        .text(new Date(item.validatedAt || item.createdAt).toLocaleDateString('fr-FR'), 390, 64, {
          width: 161,
          align: 'right',
        });
      doc.moveTo(44, 96).lineTo(551, 96).stroke('#CBD5E1');
    }

    let y = isInstitutional ? 130 : 112;

    // 2. Mention de statut si non encore validé
    if (item.status !== 'valide' && item.status !== 'archive') {
      const statusBanner =
        item.status === 'en_attente_validation'
          ? 'DOCUMENT EN ATTENTE DE VALIDATION PAR LA DIRECTION — DOCUMENT NON DÉFINITIF'
          : item.status === 'rejete'
          ? 'DOCUMENT REJETÉ — RÉVISION REQUISE AVANT ÉMISSION'
          : 'APERÇU BROUILLON — NON VALIDÉ PAR LA DIRECTION';
      doc.rect(44, y, 507, 22).fillAndStroke('#FEF3C7', '#F59E0B');
      doc
        .fillColor('#92400E')
        .font(fontBold)
        .fontSize(8)
        .text(statusBanner, 52, y + 6, { width: 491, align: 'center' });
      y += 32;
    }

    // 3. Note d'en-tête personnalisée
    if (item.headerText) {
      doc
        .fillColor('#475569')
        .font(fontRegular)
        .fontSize(8.5)
        .text(item.headerText, 44, y, {
          width: 507,
          align: hasArabicChars(item.headerText) || isArabicDoc ? 'right' : 'left',
        });
      y = Math.max(y + 18, doc.y + 8);
    }

    // 4. Encart Bénéficiaire & Objet
    doc.rect(44, y, 507, 56).fillAndStroke('#F8FAFC', '#CBD5E1');
    doc
      .fillColor('#0F172A')
      .font(fontBold)
      .fontSize(11)
      .text(item.title, 56, y + 9, {
        width: 483,
        align: hasArabicChars(item.title) || isArabicDoc ? 'right' : 'left',
      });
    const metaParts = [
      `Bénéficiaire : ${item.beneficiaryName}`,
      item.academicYearName ? `Année : ${item.academicYearName}` : null,
      item.className ? `Classe : ${item.className}` : null,
    ].filter(Boolean);
    doc
      .fillColor('#475569')
      .font(fontRegular)
      .fontSize(8.5)
      .text(metaParts.join('   ·   '), 56, y + 32, { width: 483 });

    y += 72;

    if (item.renderedSubject && item.renderedSubject !== item.title) {
      doc
        .fillColor('#1E293B')
        .font(fontBold)
        .fontSize(9.5)
        .text(`Objet : ${item.renderedSubject}`, 44, y, {
          width: 507,
          align: hasArabicChars(item.renderedSubject) || isArabicDoc ? 'right' : 'left',
        });
      y = doc.y + 12;
    }

    // 5. Corps du document (multi-paragraphes avec saut de page A4 automatique)
    const paragraphs = item.renderedBody.split(/\r?\n/);
    for (const rawLine of paragraphs) {
      const line = rawLine.trimEnd();
      if (!line.trim()) {
        y += 8;
        if (y > 700) {
          doc.addPage();
          y = 50;
        }
        continue;
      }

      if (y > 690) {
        doc.addPage();
        y = 50;
      }

      const alignRight = isArabicDoc || hasArabicChars(line);
      doc
        .fillColor('#1E293B')
        .font(fontRegular)
        .fontSize(10)
        .text(line, 44, y, {
          width: 507,
          lineGap: 3,
          align: alignRight ? 'right' : 'left',
        });
      y = doc.y + 4;
    }

    y += 22;
    if (y > 650) {
      doc.addPage();
      y = 56;
    }

    // 6. Bloc Validation, Signataire autorisé & Emplacement cachet (sans signature falsifiée)
    if (item.showSignatureBlock || item.showStampPlaceholder) {
      doc.moveTo(44, y).lineTo(551, y).stroke('#E2E8F0');
      y += 14;

      if (item.showStampPlaceholder) {
        doc.rect(44, y, 190, 68).stroke('#CBD5E1');
        doc
          .fillColor('#64748B')
          .font(fontRegular)
          .fontSize(8)
          .text(item.stampLabel || 'Emplacement réservé au cachet de l’établissement', 52, y + 26, {
            width: 174,
            align: 'center',
          });
      }

      if (item.showSignatureBlock) {
        doc
          .fillColor('#0F172A')
          .font(fontBold)
          .fontSize(9)
          .text(item.signatureLabel || 'Signature autorisée', 330, y, {
            width: 221,
            align: 'right',
          });
        doc
          .fillColor('#334155')
          .font(fontRegular)
          .fontSize(9)
          .text(item.signatoryName || 'La Direction de l’établissement', 330, y + 16, {
            width: 221,
            align: 'right',
          });

        const validationText = item.validatedAt
          ? `Validé numériquement par ${item.validatedByName || 'Direction'} le ${new Date(
              item.validatedAt
            ).toLocaleDateString('fr-FR')}`
          : 'Document non encore validé';
        doc
          .fillColor('#64748B')
          .font(fontRegular)
          .fontSize(7.5)
          .text(validationText, 300, y + 48, { width: 251, align: 'right' });
      }
      y += 82;
    }

    // 7. Pied de page & mention légale de modèle configurable
    const footerY = 755;
    doc.moveTo(44, footerY - 8).lineTo(551, footerY - 8).stroke('#E2E8F0');
    if (item.footerText) {
      doc
        .fillColor('#475569')
        .font(fontRegular)
        .fontSize(8)
        .text(item.footerText, 44, footerY, { width: 507, align: 'center' });
    }
    const disclaimer =
      item.disclaimerText ||
      'Modèle configurable géré par l’établissement — Traçabilité interne EduSmart AI.';
    doc
      .fillColor('#94A3B8')
      .font(fontRegular)
      .fontSize(7)
      .text(`${disclaimer} · Réf. ${item.referenceCode}`, 44, footerY + 14, {
        width: 507,
        align: 'center',
      });

    doc.end();
  });
}
