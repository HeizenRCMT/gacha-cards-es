import {
  CARD_CLASS_META,
  CARD_CLASSES,
  DEFAULT_HOLO_CHANCE,
  computeCardValue,
  type CardCategory,
  type CardClass,
} from './constants';
import { Card, type ICard } from '../models/Card';

function pickWeightedClass(availableClasses: CardClass[]): CardClass {
  const pool = availableClasses.map((cls) => ({
    cls,
    weight: CARD_CLASS_META[cls].weight,
  }));
  const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * totalWeight;
  for (const item of pool) {
    r -= item.weight;
    if (r <= 0) return item.cls;
  }
  return pool[pool.length - 1].cls;
}

export interface PulledCardResult {
  card: ICard;
  isHolographic: boolean;
  variant: 'normal' | 'inverted' | 'abnormal';
  value: number;
}

export async function rollPackCards(params: {
  categories: CardCategory[];
  count: number;
  holoChance?: number;
}): Promise<PulledCardResult[]> {
  const matchingCards = await Card.find({
    cardType: { $ne: 'abnormal' },
    $or: [
      { category: { $in: params.categories } },
      { categories: { $in: params.categories } },
    ],
  });
  const abnormalCards = await Card.find({ cardType: 'abnormal', parentCardId: { $in: matchingCards.map((card) => card._id) } });
  const matchingCardsById = new Map(matchingCards.map((card) => [String(card._id), card]));
  const abnormalitiesByParent = new Map<string, ICard[]>();
  for (const abnormalCard of abnormalCards) {
    const parent = matchingCardsById.get(String(abnormalCard.parentCardId));
    const parentCategories = parent?.categories?.length ? parent.categories : parent ? [parent.category] : [];
    if (!parent || !parentCategories.includes('Persona')) continue;
    const parentId = String(abnormalCard.parentCardId);
    const list = abnormalitiesByParent.get(parentId) || [];
    list.push(abnormalCard);
    abnormalitiesByParent.set(parentId, list);
  }

  if (matchingCards.length === 0) {
    throw new Error('No hay cartas disponibles en las categorías de este sobre.');
  }

  // Group cards by class so rarity drop weights govern class odds accurately
  const byClass = new Map<CardClass, ICard[]>();
  for (const card of matchingCards) {
    const list = byClass.get(card.cardClass) || [];
    list.push(card);
    byClass.set(card.cardClass, list);
  }

  const availableClasses = CARD_CLASSES.filter((cls) => (byClass.get(cls)?.length || 0) > 0);
  const holoChance =
    typeof params.holoChance === 'number' ? params.holoChance : DEFAULT_HOLO_CHANCE;

  const results: PulledCardResult[] = [];
  for (let i = 0; i < params.count; i++) {
    const chosenClass = pickWeightedClass(availableClasses);
    const classCards = byClass.get(chosenClass)!;
    const chosenCard = classCards[Math.floor(Math.random() * classCards.length)];
    const variantRoll = Math.random();
    const abnormalVariants = abnormalitiesByParent.get(String(chosenCard._id)) || [];
    const abnormalChance = chosenCard.canBeAbnormal && abnormalVariants.length ? 0.001 : 0;
    const invertedChance = chosenCard.canBeInverted ? 0.009 : 0;
    const variant = variantRoll < abnormalChance
      ? 'abnormal'
      : variantRoll < abnormalChance + invertedChance
        ? 'inverted'
        : 'normal';
    const pulledCard = variant === 'abnormal' && abnormalVariants.length
      ? abnormalVariants[Math.floor(Math.random() * abnormalVariants.length)]
      : chosenCard;
    const isHolographic = variant !== 'abnormal'
      && Boolean(chosenCard.canBeHolographic)
      && Math.random() < holoChance;
    const value = computeCardValue(pulledCard.cardClass, isHolographic || variant === 'abnormal', pulledCard.baseValue);

    results.push({
      card: pulledCard,
      isHolographic,
      variant,
      value,
    });
  }

  return results;
}
