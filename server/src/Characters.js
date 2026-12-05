const CHARACTERS = {
  voorhees_jason: {
    id: 'voorhees_jason',
    displayName: 'Voorhees Jason',
    weaponName: 'Atado de hierbas del mercado',
    unlockedByDefault: true,
    baseCooldownMs: 1000,
    skills: [
      {
        id: 'maleza_pegajosa',
        type: 'zone',
        zoneKind: 'herbs',
        name: 'Maleza Pegajosa',
        description: 'Siembras maleza a tus pies por 7s. Los Pacientes dentro se curan de a poquito y andan torpes, enredados hasta las rodillas.',
        keywords: ['defensiva'],
        radius: 4.5,
        durationMs: 7000,
        perSecond: 1.8,
        slowMs: 400,
        slowLevel: 1,
        cooldownMs: 32000,
      },
      {
        id: 'sello_hierbabuena',
        type: 'mark',
        name: 'Sello de Hierbabuena',
        description: 'Marcas a los Pacientes a menos de 4 de ti: quedan revelados 7s y tu siguiente cura sobre cada uno vale x1.8.',
        keywords: ['ofensiva'],
        windowMs: 600,
        radius: 4,
        durationMs: 7000,
        factor: 1.8,
        cooldownMs: 35000,
      },
      {
        id: 'empujon_de_vara',
        type: 'pull',
        push: true,
        name: 'Empujón de Vara',
        description: 'Un varazo que manda lejos a los Pacientes a menos de 3.5 de ti, hasta 5 de distancia. Pa que aprendan a respetar.',
        keywords: ['defensiva'],
        windowMs: 500,
        radius: 3.5,
        strength: 5,
        cooldownMs: 28000,
      },
      {
        id: 'chancaca_dulce',
        type: 'boost',
        name: 'Chancaca Dulce',
        description: 'Muerdes chancaca y corres un 50% más rápido por 4s. Energía de abuela en feria.',
        keywords: ['escapista'],
        factor: 1,
        sprintFactor: 1.5,
        durationMs: 4000,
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
        id: 'triaje',
        type: 'pulse',
        name: 'Triaje',
        description: 'Pasas lista: curas 4 a los Pacientes a menos de 9 y revelas a todos por 5s. Nadie se escapa del triaje.',
        keywords: ['bonificadora'],
        radius: 9,
        cureAmount: 4,
        revealMs: 5000,
        cooldownMs: 30000,
      },
      {
        id: 'codigo_azul',
        type: 'stun',
        name: 'Código Azul',
        description: 'Gritas código azul: los Pacientes a menos de 4.5 quedan aturdidos 1.2s del puro susto.',
        keywords: ['ofensiva'],
        windowMs: 600,
        radius: 4.5,
        durationMs: 1200,
        cooldownMs: 45000,
      },
      {
        id: 'cafe_doble',
        type: 'boost',
        name: 'Café Doble',
        description: 'Un café doble de la máquina: corres un 30% más rápido y tus curas por click valen x1.5 por 5s.',
        keywords: ['bonificadora'],
        factor: 1.5,
        sprintFactor: 1.3,
        durationMs: 5000,
        cooldownMs: 50000,
      },
      {
        id: 'pinchazo_certero',
        type: 'dart',
        name: 'Pinchazo Certero',
        description: 'Disparas una jeringa en línea recta. Al Paciente que la coma lo dejas torpe 3.5s y al final se queda tieso 0.7s.',
        keywords: ['ofensiva'],
        speed: 34,
        range: 26,
        radius: 0.5,
        slowMs: 3500,
        sleepMs: 3500,
        stunMs: 700,
        cooldownMs: 35000,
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

const DEFAULT_CHARACTER_ID = 'voorhees_jason';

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
