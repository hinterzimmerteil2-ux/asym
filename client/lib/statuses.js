export const INVERSE_NOTE = 'Aquí todo va al revés: lo que te favorece sale en rojo y lo que te perjudica en verde. A propósito.';

export const STATUSES = {
  exacerbacion: { label: 'Exacerbación', description: 'Te curan menos (20% por nivel). Sube cada vez que le atinas con una habilidad ofensiva.', color: '#e0555f', favorable: true, icon: 'jeringa_rota', dynamic: true },
  pereza: { label: 'Pereza', description: 'Tus cooldowns bajan al toque.', color: '#e0555f', favorable: true, icon: 'pereza', dynamic: true },
  acetilcolina: { label: 'Acetilcolina', description: 'Velocidad brutal aunque te quedes sin Flojera. Correr gasta Flojera y no se regenera. Los aliados que te pisan ganan velocidad, de nada.', color: '#e0555f', favorable: true, icon: 'acetilcolina', dynamic: false },
  fatiga: { label: 'Fatiga', description: 'Vas más lento y la Flojera no se regenera durante 1s tras la Acetilcolina. Resaca.', color: '#5fd58c', favorable: false, icon: 'fatiga', dynamic: false },
  impulso: { label: 'Impulso', description: 'Los aliados con Acetilcolina te prestan velocidad (+25% por nivel, uno por aliado cercano).', color: '#e0555f', favorable: true, icon: 'impulso', dynamic: true },
  respiro: { label: 'Respiro', description: 'Quieto, ahí sí: regeneras Flojera al doble.', color: '#e0555f', favorable: true, icon: 'pereza', dynamic: false },
  paraguayizador: { label: 'Paraguayizador', description: 'Invisible: el Curador no te ve y las habilidades de detección tampoco te sacan. Gastas el doble de Flojera y no se regenera. Si te pegan, se cancela y comes más endlag.', color: '#e0555f', favorable: true, icon: 'paraguayizador', dynamic: false },
  ayuno: { label: 'Ayuno', description: 'Tu Flojera no vuelve, ni rogando.', color: '#5fd58c', favorable: false, icon: 'fatiga', dynamic: false },
  endlag: { label: 'Endlag', description: 'Castigo por meter la pata.', color: '#5fd58c', favorable: false, icon: 'endlag', dynamic: false },
  ragdoll: { label: 'Ragdoll', description: 'Caído.', color: '#5fd58c', favorable: false, icon: 'ragdoll', dynamic: false },
  aturdido: { label: 'Diligencia', description: 'Aturdido.', color: '#5fd58c', favorable: false, icon: 'aturdido', dynamic: false },
  revelado: { label: 'Revelado', description: 'El Curador ve dónde estás, incluso a través de las paredes.', color: '#5fd58c', favorable: false, icon: 'ralentizado', dynamic: false },
  ralentizado: { label: 'Ralentizado', description: 'Vas a paso de camilla.', color: '#5fd58c', favorable: false, icon: 'ralentizado', dynamic: true },
};
