import PDFDocument from 'pdfkit';

export interface ReportCardPdfInput {
  school: {
    name: string;
    address: string;
    city: string;
    phone: string;
    contactEmail: string;
  };
  reportCard: {
    id: string;
    status: string;
    academic_year_name: string;
    term_name: string;
    class_name: string;
    class_level: string;
    student_code: string;
    first_name: string;
    last_name: string;
    general_average: number | null;
    class_average: number | null;
    total_coefficients: number;
    general_appreciation: string | null;
    pedagogical_decision: string | null;
    observations: string | null;
    validated_by_name: string | null;
    validated_at: string | null;
    scale: number;
    showClassAverage: boolean;
    headerNote?: string | null;
    footerNote?: string | null;
  };
  items: Array<{
    subject_name: string;
    subject_code: string;
    coefficient: number;
    student_average: number | null;
    class_average: number | null;
    assessments_count: number;
    appreciation: string | null;
  }>;
}

export function renderReportCardPdf(data: ReportCardPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const { school, reportCard, items } = data;

    // Bandeau supérieur sobre et institutionnel
    doc.rect(42, 42, 511, 68).fill('#0F172A');
    doc.fillColor('#FFFFFF').fontSize(16).font('Helvetica-Bold').text(school.name, 56, 54, {
      width: 310,
    });
    doc
      .fillColor('#CBD5E1')
      .fontSize(9)
      .font('Helvetica')
      .text(
        [school.address, school.city, school.phone].filter(Boolean).join(' · ') ||
          'Établissement scolaire EduSmart AI',
        56,
        76,
        { width: 310 }
      );

    doc
      .fillColor('#93C5FD')
      .fontSize(10)
      .font('Helvetica-Bold')
      .text('BULLETIN SCOLAIRE', 375, 56, { width: 164, align: 'right' });
    doc
      .fillColor('#FFFFFF')
      .fontSize(9)
      .font('Helvetica')
      .text(`${reportCard.academic_year_name} · ${reportCard.term_name}`, 375, 74, {
        width: 164,
        align: 'right',
      });

    if (reportCard.status === 'draft') {
      doc
        .fillColor('#FDE68A')
        .fontSize(8)
        .font('Helvetica-Bold')
        .text('APERÇU BROUILLON (NON VALIDÉ)', 375, 90, { width: 164, align: 'right' });
    }

    let y = 126;

    if (reportCard.headerNote) {
      doc.fillColor('#475569').fontSize(8.5).font('Helvetica-Oblique').text(reportCard.headerNote, 42, y, {
        width: 511,
      });
      y += 18;
    }

    // Bloc Élève
    doc.rect(42, y, 511, 52).fillAndStroke('#F8FAFC', '#CBD5E1');
    doc
      .fillColor('#0F172A')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(`${reportCard.last_name.toUpperCase()} ${reportCard.first_name}`, 54, y + 10);
    doc
      .fillColor('#475569')
      .fontSize(9)
      .font('Helvetica')
      .text(
        `Identifiant élève : ${reportCard.student_code}   ·   Classe : ${reportCard.class_name} (${reportCard.class_level})`,
        54,
        y + 28
      );

    y += 68;

    // En-tête du tableau des matières
    doc.rect(42, y, 511, 24).fill('#E2E8F0');
    doc.fillColor('#0F172A').fontSize(8.5).font('Helvetica-Bold');
    doc.text('Matière', 50, y + 7, { width: 155 });
    doc.text('Coeff', 210, y + 7, { width: 40, align: 'right' });
    doc.text(`Moy. /${reportCard.scale}`, 258, y + 7, { width: 55, align: 'right' });
    if (reportCard.showClassAverage) {
      doc.text('Moy. Classe', 320, y + 7, { width: 55, align: 'right' });
    }
    doc.text('Appréciation', 385, y + 7, { width: 160 });

    y += 24;

    // Lignes matières
    items.forEach((item, idx) => {
      if (y > 700) {
        doc.addPage();
        y = 50;
      }
      const rowHeight = 26;
      if (idx % 2 === 1) {
        doc.rect(42, y, 511, rowHeight).fill('#F8FAFC');
      }
      doc.rect(42, y, 511, rowHeight).stroke('#E2E8F0');

      doc.fillColor('#0F172A').fontSize(8.5).font('Helvetica-Bold').text(item.subject_name, 50, y + 8, {
        width: 155,
        ellipsis: true,
      });
      doc.font('Helvetica').fillColor('#334155').text(item.coefficient.toFixed(1), 210, y + 8, {
        width: 40,
        align: 'right',
      });
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(
          item.student_average !== null ? item.student_average.toFixed(2) : 'N/E',
          258,
          y + 8,
          { width: 55, align: 'right' }
        );
      if (reportCard.showClassAverage) {
        doc
          .font('Helvetica')
          .fillColor('#64748B')
          .text(
            item.class_average !== null ? item.class_average.toFixed(2) : '—',
            320,
            y + 8,
            { width: 55, align: 'right' }
          );
      }
      doc
        .font('Helvetica')
        .fillColor('#334155')
        .text(item.appreciation || '—', 385, y + 8, { width: 160, ellipsis: true });

      y += rowHeight;
    });

    y += 16;
    if (y > 680) {
      doc.addPage();
      y = 50;
    }

    // Récapitulatif général
    doc.rect(42, y, 511, 76).fillAndStroke('#F1F5F9', '#CBD5E1');
    doc.fillColor('#0F172A').fontSize(10).font('Helvetica-Bold');
    doc.text(
      `Moyenne générale : ${
        reportCard.general_average !== null
          ? `${reportCard.general_average.toFixed(2)} / ${reportCard.scale}`
          : 'Non calculée'
      }`,
      54,
      y + 12
    );
    if (reportCard.showClassAverage) {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#475569')
        .text(
          `Moyenne de la classe : ${
            reportCard.class_average !== null
              ? `${reportCard.class_average.toFixed(2)} / ${reportCard.scale}`
              : '—'
          }   ·   Total coefficients : ${reportCard.total_coefficients.toFixed(1)}`,
          54,
          y + 28
        );
    }
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#1E293B')
      .text(
        `Appréciation générale : ${reportCard.general_appreciation || '—'}`,
        54,
        y + 44,
        { width: 486 }
      );
    if (reportCard.pedagogical_decision) {
      doc
        .font('Helvetica-Bold')
        .text(`Décision pédagogique : ${reportCard.pedagogical_decision}`, 54, y + 58, {
          width: 486,
        });
    }

    y += 92;

    if (reportCard.observations) {
      doc
        .fillColor('#334155')
        .fontSize(8.5)
        .font('Helvetica')
        .text(`Observations : ${reportCard.observations}`, 42, y, { width: 511 });
      y += 28;
    }

    // Bloc Validation Direction
    doc
      .fillColor('#475569')
      .fontSize(8.5)
      .font('Helvetica')
      .text(
        reportCard.validated_at
          ? `Validé par la Direction (${reportCard.validated_by_name || 'Direction'}) le ${new Date(
              reportCard.validated_at
            ).toLocaleDateString('fr-FR')}`
          : 'Document en attente de validation par la Direction.',
        42,
        y
      );

    if (reportCard.footerNote) {
      doc
        .fillColor('#64748B')
        .fontSize(8)
        .text(reportCard.footerNote, 42, 770, { width: 511, align: 'center' });
    }

    doc.end();
  });
}
