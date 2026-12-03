const CHARACTERS = {
  yerbatero_casimiro: {
    id: 'yerbatero_casimiro',
    displayName: 'Yerbatero Casimiro',
    weaponName: 'Atado de hierbas del mercado',
    unlockedByDefault: true,
    baseCooldownMs: 1000,
    skills: [
      {
        id: 'pulso_hierbas',
        type: 'zone',
        zoneKind: 'herbs',
        name: 'Ronda de Emoliente',
        description: 'Echas un círculo de hierbas a tus pies por 6s. Los Pacientes dentro se curan de a poquito, pero quedan revelados: el olor delata.',
        keywords: ['bonificadora'],
        radius: 5,
        durationMs: 6000,
        perSecond: 2.6,
        cooldownMs: 30000,
      },
      {
        id: 'somnifero_valeriana',
        type: 'gas',
        name: 'Mate de Valeriana',
        description: 'Lanzas un termo a 6 de distancia. La nube dura 4.5s y ralentiza; quien la respire casi 1s se duerme 1.5s, de puro relajado.',
        keywords: ['ofensiva'],
        reach: 6,
        radius: 3,
        durationMs: 4500,
        sleepAfterMs: 900,
        stunMs: 1500,
        cooldownMs: 45000,
      },
      {
        id: 'raiz_atrayente',
        type: 'root',
        name: 'Raíz Terca',
        description: 'Sale una raíz disparada en línea recta. Al primer Paciente que toque lo jala hacia ti y lo deja pegado 1s.',
        keywords: ['ofensiva'],
        speed: 18,
        range: 13,
        radius: 0.7,
        pullStrength: 6,
        stunMs: 1000,
        cooldownMs: 30000,
      },
      {
        id: 'tonico_reforzado',
        type: 'boost',
        name: 'Siete Raíces',
        description: 'Tus curas por click valen doble por 5s y te curas 20 HP, pero andas lento como lunes mientras dure.',
        keywords: ['bonificadora'],
        factor: 2,
        selfHeal: 20,
        slowMs: 5000,
        slowLevel: 1,
        durationMs: 5000,
        cooldownMs: 40000,
      },
    ],
  },
  tecnica_rosalia: {
    id: 'tecnica_rosalia',
    displayName: 'Técnica Rosalía',
    weaponName: 'Jeringa de la guardia nocturna',
    unlockedByDefault: true,
    baseCooldownMs: 800,
    skills: [
      {
        id: 'ronda_suero',
        type: 'zone',
        zoneKind: 'drip',
        name: 'Suero de Guardia',
        description: 'Clavas un gotero a tus pies por 8s. Cura de golpe a los Pacientes pegados a él, y quien pase cerca queda revelado. Aquí nadie duerme.',
        keywords: ['bonificadora'],
        radius: 3.5,
        burstRadius: 4,
        cureAmount: 12,
        durationMs: 8000,
        cooldownMs: 30000,
      },
      {
        id: 'anestesia',
        type: 'dart',
        name: 'Siesta Express',
        description: 'Disparas un dardo en línea recta. Al Paciente que lo coma le entra el sueño: se ralentiza y a los 1.8s se desmaya 2s.',
        keywords: ['ofensiva'],
        speed: 28,
        range: 22,
        radius: 0.55,
        slowMs: 1800,
        sleepMs: 1800,
        stunMs: 2000,
        cooldownMs: 50000,
      },
      {
        id: 'camilla_magnetica',
        type: 'gurney',
        name: 'Camilla Fugitiva',
        description: 'Lanzas una camilla que cruza el mapa en línea recta y se lleva a todos los Pacientes que pille, sin pedir permiso.',
        keywords: ['ofensiva'],
        speed: 11,
        range: 15,
        radius: 1.4,
        cooldownMs: 40000,
      },
      {
        id: 'desinfectante',
        type: 'purge',
        name: 'Alcohol de 96',
        description: 'Anula las cartas activas y drena 40 de Flojera. Los Módulos cercanos quedan fuera de servicio 6s. Arde, pero es por tu bien.',
        keywords: ['defensiva'],
        radius: 7,
        flojeraDrain: 40,
        lockMs: 6000,
        cooldownMs: 45000,
      },
    ],
  },
};

const GENERIC_MELEE = {
  id: 'golpe_aturdidor',
  type: 'melee_stun',
  name: 'Atún Medicinal',
  description: 'Lata grande, pesca fresca y cero ternura',
  keywords: ['ofensiva'],
  radius: 1.1,
  reach: 1.3,
  windowMs: 450,
  durationMs: 500,
  cooldownMs: 1800,
  missEndlagMs: 250,
  hitBoostMs: 700,
  hitBoostFactor: 1.06,
};

const DEFAULT_CHARACTER_ID = 'yerbatero_casimiro';

function getCharacter(characterId) {
  return CHARACTERS[characterId] || CHARACTERS[DEFAULT_CHARACTER_ID];
}

function getUnlockedCharacterIds() {
  return Object.values(CHARACTERS)
    .filter((c) => c.unlockedByDefault)
    .map((c) => c.id);
}

function withOverride(character, override) {
  if (!override || !override.length) return character.skills;
  return character.skills.map((s, i) => override[i] || s);
}

function publicSkills(character, override) {
  return withOverride(character, override).map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    keywords: s.keywords,
    cooldownMs: s.cooldownMs,
  }));
}

function listCharacters() {
  return Object.values(CHARACTERS).map((c) => ({
    id: c.id,
    displayName: c.displayName,
    weaponName: c.weaponName,
    skills: publicSkills(c),
  }));
}

module.exports = {
  CHARACTERS,
  DEFAULT_CHARACTER_ID,
  GENERIC_MELEE,
  getCharacter,
  getUnlockedCharacterIds,
  listCharacters,
  publicSkills,
  withOverride,
};
