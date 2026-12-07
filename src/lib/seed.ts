import { Pack } from '../models/Pack';
import { Card } from '../models/Card';
import { AwardSettings } from '../models/AwardSettings';
import {
  CARD_CATEGORIES,
  CATEGORY_DESCRIPTIONS,
  type CardCategory,
} from './constants';

const PACK_COLORS: Record<CardCategory, string> = {
  Persona: '#e5e7eb',
  Momentos: '#fb7185',
  Bots: '#60a5fa',
  Juegos: '#c084fc',
  Muertos: '#9ca3af',
  Staff: '#fbbf24',
  Dibujos: '#f472b6',
  IA: '#4ade80',
};

export async function ensureSeeded(): Promise<void> {
  // Migrate any legacy 'Person' category values to 'Persona'
  await Promise.all([
    Card.updateMany({ category: 'Person' as never }, { $set: { category: 'Persona' } }),
    Pack.updateMany(
      { slug: { $in: ['pack-person', 'pack-persona'] } },
      {
        $set: {
          name: 'Pack Personas',
          slug: 'pack-persona',
          description: `${CATEGORY_DESCRIPTIONS.Persona} Contiene 5 cartas de categoría Persona.`,
        },
      }
    ),
    Pack.updateMany(
      { categories: 'Person' as never },
      { $set: { 'categories.$[el]': 'Persona' } },
      { arrayFilters: [{ el: 'Person' }] }
    ),
  ]);

  const packCount = await Pack.countDocuments();
  if (packCount === 0) {
    const categoryPacks = CARD_CATEGORIES.map((category) => ({
      name: category === 'Persona' ? 'Pack Personas' : `Pack ${category}`,
      slug: `pack-${category.toLowerCase()}`,
      description: `${CATEGORY_DESCRIPTIONS[category]} Contiene 5 cartas de categoría ${category}.`,
      categories: [category],
      cardsPerPack: 5,
      cost: 1,
      holoChance: 0.14,
      accentColor: PACK_COLORS[category],
      isActive: true,
    }));

    const mixedPack = {
      name: 'Sobre Mixto Universal',
      slug: 'pack-mixto',
      description: `Incluye las ${CARD_CATEGORIES.length} categorías combinadas. Recibe 5 cartas aleatorias de todo el catálogo.`,
      categories: [...CARD_CATEGORIES],
      cardsPerPack: 5,
      cost: 1,
      holoChance: 0.18,
      accentColor: '#d1d5db',
      isActive: true,
    };

    await Pack.insertMany([mixedPack, ...categoryPacks]);
  }

  // Add the new category pack to existing databases without replacing custom packs.
  await Pack.updateOne(
    { slug: 'pack-mixto' },
    {
      $addToSet: { categories: 'Momentos' },
      $set: { description: `Incluye las ${CARD_CATEGORIES.length} categorías combinadas. Recibe 5 cartas aleatorias de todo el catálogo.` },
    }
  );
  await Pack.updateOne(
    { slug: 'pack-momentos' },
    {
      $setOnInsert: {
        name: 'Pack Momentos',
        slug: 'pack-momentos',
        description: `${CATEGORY_DESCRIPTIONS.Momentos} Contiene 5 cartas de categoría Momentos.`,
        categories: ['Momentos'],
        cardsPerPack: 5,
        cost: 1,
        holoChance: 0.14,
        accentColor: PACK_COLORS.Momentos,
        isActive: true,
      },
    },
    { upsert: true }
  );

  const settings = await AwardSettings.findOne({ key: 'main' });
  if (!settings) {
    await AwardSettings.create({
      key: 'main',
      normalPublicVisible: false,
      principalPublicVisible: false,
      normalVotingOpen: false,
      principalVotingOpen: false,
      normalVotePhase: 'nominees',
      principalVotePhase: 'nominees',
      normalTitle: 'Premios — Categorías Normales',
      principalTitle: 'Premios — Categorías Principales',
    });
  }
}
