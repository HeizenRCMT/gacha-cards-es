import type { APIRoute } from 'astro';
import PptxGenJS from 'pptxgenjs';
import { getCurrentUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { AwardCategory } from '../../../models/AwardCategory';
import { AwardSettings } from '../../../models/AwardSettings';

export const GET: APIRoute = async ({ url, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Solo los administradores pueden exportar presentaciones.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const section = url.searchParams.get('section') === 'principal' ? 'principal' : 'normal';

  await connectDB();
  const [settings, categories] = await Promise.all([
    AwardSettings.findOne({ key: 'main' }),
    AwardCategory.find({ section }).sort({ order: 1, createdAt: 1 }),
  ]);

  const title =
    section === 'principal'
      ? settings?.principalTitle || 'Premios — Categorías Principales'
      : settings?.normalTitle || 'Premios — Categorías Normales';

  const subtitle =
    section === 'principal'
      ? 'Categorías Principales • Gala de Resultados'
      : 'Categorías Normales • Gala de Resultados';

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = title;
  pptx.author = user.username;

  const BG_DARK = '141518';
  const CARD_BG = '1F2126';
  const BORDER_COL = '32363F';
  const TEXT_LIGHT = 'F3F4F6';
  const TEXT_MUTED = '9CA3AF';
  const ACCENT_GOLD = section === 'principal' ? 'FBBF24' : 'D1D5DB';

  // 1. Cover Slide
  const cover = pptx.addSlide();
  cover.background = { color: BG_DARK };
  cover.addShape(pptx.ShapeType.rect, {
    x: 0.7,
    y: 0.9,
    w: 8.6,
    h: 3.8,
    fill: { color: CARD_BG },
    line: { color: BORDER_COL, width: 1.5 },
  });
  cover.addText(subtitle.toUpperCase(), {
    x: 1.1,
    y: 1.35,
    w: 7.8,
    h: 0.4,
    fontSize: 12,
    bold: true,
    color: ACCENT_GOLD,
    charSpacing: 3,
  });
  cover.addText(title, {
    x: 1.1,
    y: 1.9,
    w: 7.8,
    h: 1.2,
    fontSize: 34,
    bold: true,
    color: TEXT_LIGHT,
  });
  cover.addText(
    `${categories.length} categorías • Generado el ${new Date().toLocaleDateString('es-ES')}`,
    {
      x: 1.1,
      y: 3.6,
      w: 7.8,
      h: 0.5,
      fontSize: 14,
      color: TEXT_MUTED,
    }
  );

  // 2. Per-category slides
  categories.forEach((cat, idx) => {
    const sortedOptions = [...cat.options].sort(
      (a, b) =>
        Number(b.isWinner) - Number(a.isWinner) ||
        b.winnerVotes - a.winnerVotes ||
        b.nomineeVotes - a.nomineeVotes
    );

    const totalWinnerVotes = sortedOptions.reduce((s, o) => s + o.winnerVotes, 0);
    const totalNomineeVotes = sortedOptions.reduce((s, o) => s + o.nomineeVotes, 0);

    // Nominees overview slide
    const nomSlide = pptx.addSlide();
    nomSlide.background = { color: BG_DARK };
    nomSlide.addText(`CATEGORÍA ${idx + 1} DE ${categories.length}`, {
      x: 0.7,
      y: 0.45,
      w: 8.6,
      h: 0.3,
      fontSize: 11,
      bold: true,
      color: ACCENT_GOLD,
      charSpacing: 2,
    });
    nomSlide.addText(cat.title, {
      x: 0.7,
      y: 0.8,
      w: 8.6,
      h: 0.6,
      fontSize: 26,
      bold: true,
      color: TEXT_LIGHT,
    });
    if (cat.description) {
      nomSlide.addText(cat.description, {
        x: 0.7,
        y: 1.4,
        w: 8.6,
        h: 0.4,
        fontSize: 13,
        color: TEXT_MUTED,
      });
    }

    const topNominees = sortedOptions.slice(0, 6);
    topNominees.forEach((opt, i) => {
      const yPos = 2.0 + i * 0.55;
      nomSlide.addShape(pptx.ShapeType.rect, {
        x: 0.7,
        y: yPos,
        w: 8.6,
        h: 0.46,
        fill: { color: CARD_BG },
        line: { color: BORDER_COL, width: 1 },
      });
      nomSlide.addText(`${i + 1}. ${opt.name}${opt.subtitle ? ` — ${opt.subtitle}` : ''}`, {
        x: 0.9,
        y: yPos + 0.06,
        w: 5.8,
        h: 0.34,
        fontSize: 13,
        color: TEXT_LIGHT,
      });
      nomSlide.addText(
        `Nominación: ${opt.nomineeVotes} • Final: ${opt.winnerVotes}`,
        {
          x: 6.7,
          y: yPos + 0.06,
          w: 2.4,
          h: 0.34,
          fontSize: 11,
          align: 'right',
          color: TEXT_MUTED,
        }
      );
    });

    // Winner reveal slide
    const winSlide = pptx.addSlide();
    winSlide.background = { color: BG_DARK };
    winSlide.addText(`GANADOR • ${cat.title.toUpperCase()}`, {
      x: 0.7,
      y: 0.6,
      w: 8.6,
      h: 0.35,
      fontSize: 12,
      bold: true,
      color: ACCENT_GOLD,
      charSpacing: 2,
    });

    const winner = sortedOptions[0];
    winSlide.addShape(pptx.ShapeType.rect, {
      x: 0.9,
      y: 1.25,
      w: 8.2,
      h: 3.1,
      fill: { color: CARD_BG },
      line: { color: ACCENT_GOLD, width: 2 },
    });

    if (winner) {
      const pct =
        totalWinnerVotes > 0
          ? Math.round((winner.winnerVotes / totalWinnerVotes) * 100)
          : totalNomineeVotes > 0
            ? Math.round((winner.nomineeVotes / totalNomineeVotes) * 100)
            : 0;
      winSlide.addText(winner.name, {
        x: 1.2,
        y: 1.8,
        w: 7.6,
        h: 0.9,
        fontSize: 32,
        bold: true,
        align: 'center',
        color: TEXT_LIGHT,
      });
      if (winner.subtitle) {
        winSlide.addText(winner.subtitle, {
          x: 1.2,
          y: 2.75,
          w: 7.6,
          h: 0.5,
          fontSize: 16,
          align: 'center',
          color: TEXT_MUTED,
        });
      }
      winSlide.addText(
        `Votos finales: ${winner.winnerVotes}  •  Votos nominación: ${winner.nomineeVotes}${pct > 0 ? `  •  ${pct}%` : ''}`,
        {
          x: 1.2,
          y: 3.45,
          w: 7.6,
          h: 0.45,
          fontSize: 13,
          align: 'center',
          color: ACCENT_GOLD,
        }
      );
    } else {
      winSlide.addText('Sin nominados registrados', {
        x: 1.2,
        y: 2.4,
        w: 7.6,
        h: 0.6,
        fontSize: 22,
        align: 'center',
        color: TEXT_MUTED,
      });
    }
  });

  // 3. Closing slide
  const endSlide = pptx.addSlide();
  endSlide.background = { color: BG_DARK };
  endSlide.addText('FIN DE LA PRESENTACIÓN', {
    x: 1,
    y: 2.1,
    w: 8,
    h: 0.7,
    fontSize: 28,
    bold: true,
    align: 'center',
    color: TEXT_LIGHT,
  });
  endSlide.addText(title, {
    x: 1,
    y: 2.9,
    w: 8,
    h: 0.5,
    fontSize: 15,
    align: 'center',
    color: TEXT_MUTED,
  });

  const buffer = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
  const filename =
    section === 'principal'
      ? 'Premios_Categorias_Principales.pptx'
      : 'Premios_Categorias_Normales.pptx';

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
};
