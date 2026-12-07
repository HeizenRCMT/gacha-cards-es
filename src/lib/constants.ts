export const CARD_CATEGORIES = [
  'Persona',
  'Momentos',
  'Bots',
  'Juegos',
  'Muertos',
  'Staff',
  'Dibujos',
  'IA',
] as const;

export type CardCategory = (typeof CARD_CATEGORIES)[number];

export const CARD_CLASSES = [
  'Apex',
  'Mítica',
  'Legendario',
  'Épico',
  'Raro',
  'Meh',
  'Común',
] as const;

export type CardClass = (typeof CARD_CLASSES)[number];

export interface CardClassMeta {
  name: CardClass;
  rank: number; // 1 = rarest/highest
  baseValue: number;
  weight: number; // gacha drop weight
  glowType: 'rgb' | 'red' | 'golden' | 'purple' | 'blue' | 'green' | 'lightgrey';
  color: string;
  badgeBg: string;
}

export const CARD_CLASS_META: Record<CardClass, CardClassMeta> = {
  Apex: {
    name: 'Apex',
    rank: 1,
    baseValue: 1500,
    weight: 0.02,
    glowType: 'rgb',
    color: '#ffffff',
    badgeBg: 'linear-gradient(90deg, #ff4d4d, #f9cb28, #4ade80, #38bdf8, #c084fc)',
  },
  Mítica: {
    name: 'Mítica',
    rank: 2,
    baseValue: 900,
    weight: 0.08,
    glowType: 'red',
    color: '#ef4444',
    badgeBg: 'rgba(239, 68, 68, 0.18)',
  },
  Legendario: {
    name: 'Legendario',
    rank: 3,
    baseValue: 450,
    weight: 0.4,
    glowType: 'golden',
    color: '#fbbf24',
    badgeBg: 'rgba(251, 191, 36, 0.16)',
  },
  Épico: {
    name: 'Épico',
    rank: 4,
    baseValue: 200,
    weight: 2,
    glowType: 'purple',
    color: '#c084fc',
    badgeBg: 'rgba(168, 85, 247, 0.18)',
  },
  Raro: {
    name: 'Raro',
    rank: 5,
    baseValue: 85,
    weight: 8,
    glowType: 'blue',
    color: '#60a5fa',
    badgeBg: 'rgba(59, 130, 246, 0.18)',
  },
  Meh: {
    name: 'Meh',
    rank: 6,
    baseValue: 30,
    weight: 24,
    glowType: 'green',
    color: '#4ade80',
    badgeBg: 'rgba(34, 197, 94, 0.16)',
  },
  Común: {
    name: 'Común',
    rank: 7,
    baseValue: 10,
    weight: 65.5,
    glowType: 'lightgrey',
    color: '#d4d4d8',
    badgeBg: 'rgba(212, 212, 216, 0.14)',
  },
};

export const HOLO_VALUE_MULTIPLIER = 2.5;
export const DEFAULT_HOLO_CHANCE = 0.14;
export const CARDS_PER_PACK = 5;

export const MAX_PACK_CHARGES = 10;
export const PACK_REGEN_MS = 10 * 60 * 1000; // 1 sobre cada 10 minutos

export function computeCardValue(
  cardClass: CardClass,
  isHolographic: boolean,
  customBaseValue?: number | null
): number {
  const base =
    typeof customBaseValue === 'number' && customBaseValue > 0
      ? customBaseValue
      : CARD_CLASS_META[cardClass]?.baseValue ?? 10;
  return isHolographic ? Math.round(base * HOLO_VALUE_MULTIPLIER) : base;
}

export function computeRarenessScore(cardClass: CardClass, isHolographic: boolean): number {
  const rank = CARD_CLASS_META[cardClass]?.rank ?? 7;
  return (8 - rank) * 100 + (isHolographic ? 55 : 0);
}

export const CATEGORY_DESCRIPTIONS: Record<CardCategory, string> = {
  Persona: 'Personas icónicas, miembros y leyendas.',
  Momentos: 'Escenas, recuerdos y acontecimientos destacados.',
  Bots: 'Bots automáticos, utilidades y entidades digitales.',
  Juegos: 'Personajes, momentos y reliquias de videojuegos.',
  Muertos: 'Cartas caídas, olvidadas o del más allá.',
  Staff: 'Administradores, moderadores y equipo del servidor.',
  Dibujos: 'Ilustraciones, arte original y bocetos.',
  IA: 'Modelos, inteligencias artificiales y creaciones sintéticas.',
};

export const DEFAULT_NAME_GRADIENTS = [
  { label: 'Plata Minimal', value: 'linear-gradient(90deg, #f3f4f6, #9ca3af)' },
  { label: 'Grafito Brillo', value: 'linear-gradient(90deg, #ffffff, #6b7280, #e5e7eb)' },
  { label: 'Oro Suave', value: 'linear-gradient(90deg, #fde68a, #f59e0b)' },
  { label: 'Rojo Mítico', value: 'linear-gradient(90deg, #fecaca, #ef4444)' },
  { label: 'Violeta Neón', value: 'linear-gradient(90deg, #e9d5ff, #a855f7)' },
  { label: 'Cian Frío', value: 'linear-gradient(90deg, #bae6fd, #3b82f6)' },
  { label: 'Prisma Apex', value: 'linear-gradient(90deg, #f87171, #fbbf24, #4ade80, #60a5fa, #c084fc)' },
];

export const DEFAULT_BG_GRADIENTS = [
  { label: 'Carbón Neutro', value: 'linear-gradient(135deg, #17181b 0%, #24262b 100%)' },
  { label: 'Pizarra Profunda', value: 'linear-gradient(135deg, #111317 0%, #1f242d 100%)' },
  { label: 'Ceniza Clara', value: 'linear-gradient(135deg, #222429 0%, #34373f 100%)' },
  { label: 'Carmesí Oscuro', value: 'linear-gradient(135deg, #1c1416 0%, #2e191d 100%)' },
  { label: 'Obsidiana Violeta', value: 'linear-gradient(135deg, #17161c 0%, #272136 100%)' },
  { label: 'Acero Azul', value: 'linear-gradient(135deg, #151921 0%, #1f2b3d 100%)' },
];
