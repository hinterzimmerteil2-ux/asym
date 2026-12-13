const Constants = require('./Constants');
const http = require('http');
const { WebSocketServer } = require('ws');
const { MessageType, encode, decode } = require('./protocol');
const { RoomManager } = require('./RoomManager');
const GameMap = require('./GameMap');
const Characters = require('./Characters');
const Cards = require('./Cards');
const Roles = require('./Roles');
const { registerAuthRoutes } = require('./auth/routes');
const { ensureReady, status: dbStatus } = require('./auth/db');
const { registerCommunityRoutes } = require('./community');
const { verifyToken } = require('./auth/jwt');
const Security = require('./security');
const Stats = require('./Stats');

const PORT = process.env.PORT || 3001;
const roomManager = new RoomManager();

const httpRoutes = new Map();
registerAuthRoutes(httpRoutes);
registerCommunityRoutes(httpRoutes);

// El cliente (Vercel) y el servidor (Render) viven en dominios distintos,
// así que el navegador exige CORS en toda respuesta HTTP (incluido el
// preflight OPTIONS) o bloquea el fetch con "Failed to fetch" sin siquiera
// mostrar el error real del servidor.
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

function applyCors(req, res) {
  const origin = req.headers.origin;
  Security.applySecurityHeaders(res);
  if (origin && Security.allowedOrigin(origin, CLIENT_URL)) res.setHeader('Access-Control-Allow-Origin', origin);
  else if (!origin) res.setHeader('Access-Control-Allow-Origin', CLIENT_URL);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

const httpServer = http.createServer((req, res) => {
  applyCors(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', rooms: roomManager.roomCount(), db: dbStatus() }));
    return;
  }

  if (url.pathname === '/rooms' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ rooms: roomManager.listRooms() }));
    return;
  }

  if (url.pathname === '/leaderboard' && req.method === 'GET') {
    if (!Security.rateLimit(`lb:${Security.clientIp(req)}`, 60, 60 * 1000)) {
      Security.tooMany(res);
      return;
    }
    Stats.leaderboard(20).then((leaders) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ leaders }));
    }).catch(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ leaders: [] }));
    });
    return;
  }

  if (url.pathname === '/profile' && req.method === 'GET') {
    const session = verifyToken((req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!session) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Inicia sesión para ver tu perfil.' }));
      return;
    }
    if (!Security.rateLimit(`profile:${session.userId}`, 30, 60 * 1000)) {
      Security.tooMany(res);
      return;
    }
    Stats.profile(session.userId).then((profile) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ profile, account: session.kind === 'account', name: session.displayName }));
    }).catch(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ profile: null, account: session.kind === 'account', name: session.displayName }));
    });
    return;
  }

  if (url.pathname === '/maps' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ maps: GameMap.listMaps() }));
    return;
  }

  if (url.pathname === '/maps/layout' && req.method === 'GET') {
    const wanted = url.searchParams.get('id') || '';
    require('./community').ensureMap(wanted).catch(() => false).then(() => {
      const layout = GameMap.getLayoutCopy(wanted);
      res.writeHead(layout ? 200 : 404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(layout ? { layout } : { error: 'Ese mapa no existe, pe.' }));
    });
    return;
  }

  if (url.pathname === '/maps' && req.method === 'POST') {
    const bearer = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!verifyToken(bearer)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Inicia sesión para registrar un mapa.' }));
      return;
    }
    if (!Security.rateLimit(`maps:${Security.clientIp(req)}`, 10, 60 * 1000)) {
      Security.tooMany(res);
      return;
    }
    Security.readJsonBody(req, res, 400 * 1024, (layout) => {
      try {
        const saved = GameMap.registerMap(layout);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ map: { id: saved.id, name: saved.name, custom: true } }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  const handler = httpRoutes.get(url.pathname);
  if (handler) {
    handler(req, res, url);
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Asym game server running');
});

const WS_MAX_PAYLOAD = 64 * 1024;
const WS_MSG_PER_SEC = 240;
const WS_MAX_PER_IP = 16;
const ROOM_ID_RE = /^[\p{L}\p{N}_ -]{1,32}$/u;
const ipConnections = new Map();

const wss = new WebSocketServer({
  server: httpServer,
  maxPayload: WS_MAX_PAYLOAD,
  perMessageDeflate: { threshold: 256, serverNoContextTakeover: true, clientNoContextTakeover: true, concurrencyLimit: 8, zlibDeflateOptions: { level: 3 } },
  verifyClient: ({ origin }) => !origin || Security.allowedOrigin(origin, CLIENT_URL),
});

wss.on('connection', (ws, req) => {
  let playerId = null;
  let currentRoomId = null;

  const ip = Security.clientIp(req);
  const open = (ipConnections.get(ip) || 0) + 1;
  if (open > WS_MAX_PER_IP) {
    ws.close(1013, 'Demasiadas conexiones');
    return;
  }
  ipConnections.set(ip, open);
  ws.on('close', () => {
    const left = (ipConnections.get(ip) || 1) - 1;
    if (left <= 0) ipConnections.delete(ip);
    else ipConnections.set(ip, left);
  });
  let winStart = Date.now();
  let winCount = 0;

  if (ws._socket && ws._socket.setNoDelay) ws._socket.setNoDelay(true);
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    const t = Date.now();
    if (t - winStart >= 1000) {
      winStart = t;
      winCount = 0;
    }
    winCount += 1;
    if (winCount > WS_MSG_PER_SEC) {
      ws.close(1008, 'Demasiados mensajes');
      return;
    }
    const msg = decode(raw.toString());
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case MessageType.JOIN_ROOM: {
        const token = typeof msg.payload.token === 'string' ? msg.payload.token : '';
        // Dos jugadores que escriben "Sala1" y "sala1 " (con espacio o
        // mayúsculas distintas) deben terminar en la MISMA sala. Sin
        // normalizar acá, el Map de RoomManager los trata como salas
        // distintas y cada uno ve el lobby "vacío", la causa más común
        // de "no encuentro al otro jugador".
        const roomId = typeof msg.payload.roomId === 'string' ? msg.payload.roomId.trim().toLowerCase() : '';
        if (!roomId || !token || !ROOM_ID_RE.test(roomId)) {
          ws.send(encode(MessageType.ERROR, { message: 'roomId y token son requeridos' }));
          return;
        }
        if (!roomManager.canCreate(roomId)) {
          ws.send(encode(MessageType.ERROR, { message: 'Ya hay salas de sobra. Entra a una que ya esté abierta.' }));
          return;
        }
        const session = verifyToken(token);
        if (!session) {
          ws.send(encode(MessageType.ERROR, { message: 'Sesión inválida o vencida, ya fue. Inicia sesión de nuevo.' }));
          return;
        }
        playerId = session.userId;
        const playerName = Security.cleanText(session.displayName, 30) || 'Jugador';

        const room = roomManager.getOrCreateRoom(roomId);
        const resuming = room.canResume(playerId);
        if (!resuming && room.isFull()) {
          ws.send(encode(MessageType.ROOM_FULL, {}));
          return;
        }

        if (resuming) room.reattachPlayer(playerId, ws);
        else room.addPlayer(playerId, ws, playerName);
        const joined = room.players.get(playerId);
        if (joined) joined.account = session.kind === 'account';
        currentRoomId = roomId;

        ws.send(encode(MessageType.ROOM_JOINED, {
          roomId,
          playerId,
          phase: room.phase,
          players: room.getPlayersSummary(),
          isAsymRole: room.players.get(playerId).isAsymRole,
          chatHistory: room.chatHistory,
          hostId: room.hostId,
          characters: Characters.listCharacters(),
          cards: Cards.listCards(),
          mapId: room.mapId,
          mapSeedWanted: room.mapSeedWanted == null ? null : room.mapSeedWanted,
          isDefault: room.isDefault,
          startAt: room.startAt || null,
          votes: room.votes,
          mutation: room.mutation,
          mode: room.mode,
          secondCuratorId: room.secondCuratorId,
          secondCuratorRandom: Boolean(room.secondCuratorRandom),
          modeVoteOpen: room.modeVoteOpen(),
          bossOn: room.bossOn,
          supersMode: room.supersMode,
          superIds: [...room.superIds],
          bossId: room.bossId,
          mutations: Object.entries(Constants.MUTATIONS).map(([id, m]) => ({ id, name: m.name })),
          maps: GameMap.listMaps(),
          lobbyPlatforms: GameMap.LOBBY_PLATFORMS,
        }));

        if (resuming) room.resumeFor(playerId);
        room.broadcast(MessageType.ROOM_UPDATE, { players: room.getPlayersSummary(), hostId: room.hostId }, playerId);
        break;
      }

      case MessageType.SET_ASYM_ROLE: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setAsymRole(playerId, msg.payload.targetPlayerId);
        break;
      }

      case MessageType.SELECT_CHARACTER: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.selectCharacter(playerId, msg.payload.characterId);
        break;
      }

      case MessageType.ADD_BOT: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.addBot(playerId, msg.payload && msg.payload.tutorial === true);
        break;
      }

      case MessageType.REMOVE_BOT: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.removeBot(playerId);
        break;
      }

      case MessageType.SET_SUPERS: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setSupers(playerId, msg.payload.mode, msg.payload.ids);
        break;
      }

      case MessageType.SET_SUPER_PREF: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setSuperPref(playerId, Boolean(msg.payload.on));
        break;
      }

      case MessageType.SET_MODE: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setMode(playerId, msg.payload.mode, msg.payload.secondId);
        break;
      }

      case MessageType.BOSS_SIZE: {
        const room = roomManager.getRoom(currentRoomId);
        if (room) room.bossSize(playerId, msg.payload.size);
        break;
      }

      case MessageType.BOSS_CROUCH: {
        const room = roomManager.getRoom(currentRoomId);
        if (room) room.bossCrouch(playerId, msg.payload.on);
        break;
      }

      case MessageType.SET_BOSS: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setBoss(playerId, msg.payload.on, msg.payload.bossId);
        break;
      }

      case MessageType.SET_MUTATION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setMutation(playerId, msg.payload.mutation);
        break;
      }

      case MessageType.SET_MAP: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setMap(playerId, msg.payload.mapId, false, msg.payload.seed);
        break;
      }

      case MessageType.START_GAME: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        if (room.hostId !== playerId) {
          ws.send(encode(MessageType.ERROR, { message: 'Solo el host puede iniciar la partida, pe' }));
          return;
        }
        if (room.players.size < 2) {
          ws.send(encode(MessageType.ERROR, { message: 'Sin 1 Curador y 1 Paciente como mínimo no hay partida' }));
          return;
        }
        room.startMatch();
        break;
      }

      case MessageType.SET_COSMETICS: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setCosmetics(playerId, msg.payload.cosmetics);
        break;
      }

      case MessageType.SET_DISPLAY_NAME: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setDisplayName(playerId, msg.payload.displayName);
        break;
      }

      case MessageType.USE_CARD_ACTION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.useCard(playerId, msg.payload.slot, msg.payload.variant);
        break;
      }

      case MessageType.SUPER_ACTION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.superAction(playerId, msg.payload && msg.payload.mode, msg.payload && msg.payload.face, msg.payload && msg.payload.aim, msg.payload && msg.payload.ay);
        break;
      }

      case MessageType.SET_OP: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.setOp(playerId, msg.payload && msg.payload.targetPlayerId, Boolean(msg.payload && msg.payload.on));
        break;
      }

      case MessageType.ADMIN_STATUS: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        const pl = msg.payload || {};
        room.adminStatus(playerId, pl.kind, pl.ms, pl.targets, Boolean(pl.remove), pl.level);
        break;
      }

      case MessageType.ADMIN_TIME: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        const pl = msg.payload || {};
        room.adminTime(playerId, pl.seconds, Boolean(pl.infinite));
        break;
      }

      case MessageType.ADMIN_SCALE: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.adminScale(playerId, msg.payload ? msg.payload.scale : undefined, msg.payload ? msg.payload.cd : undefined);
        break;
      }

      case MessageType.ADMIN_ATTR: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        const pl = msg.payload || {};
        room.adminAttr(playerId, pl.kind, pl.value, pl.targets);
        break;
      }

      case MessageType.ADMIN_GRANT: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        const pl = msg.payload || {};
        room.adminGrant(playerId, pl.kind, pl.id, pl.slot, pl.targets);
        break;
      }

      case MessageType.TOWER_ACTION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room || room.phase !== 'action') return;
        room.towerAction(playerId, msg.payload && msg.payload.op, msg.payload && msg.payload.x, msg.payload && msg.payload.z, msg.payload && msg.payload.pitch);
        break;
      }

      case MessageType.SUPER_PREVIEW: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.superPreview(playerId, msg.payload && msg.payload.mode, msg.payload && msg.payload.face, msg.payload && msg.payload.aim, msg.payload && msg.payload.ay);
        break;
      }

      case MessageType.SELECT_ROLE: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.selectRole(playerId, msg.payload && msg.payload.roleId);
        break;
      }

      case MessageType.CHOOSE_CARD_ACTION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.chooseCard(playerId, msg.payload.slot, msg.payload.cardId);
        break;
      }

      case MessageType.VOTE: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.castVote(playerId, msg.payload.kind, msg.payload.value);
        break;
      }

      case MessageType.REROLL_CARD: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.rerollCard(playerId, msg.payload.cardId);
        break;
      }

      case MessageType.RETURN_TO_LOBBY: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.returnToLobby(playerId);
        break;
      }

      case MessageType.CHAT_MESSAGE: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.handleChatMessage(playerId, msg.payload.text);
        break;
      }

      case MessageType.PLAYER_INPUT: {
        const room = roomManager.getRoom(currentRoomId);
        // El movimiento funciona en CUALQUIER fase (lobby incluido).
        if (!room) return;
        room.applyPlayerInput(playerId, msg.payload.input || {});
        break;
      }

      case MessageType.GHOST_REVEAL: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room || room.phase !== 'action') return;
        room.revealGhost(playerId);
        break;
      }

      case MessageType.CURE_ACTION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room || room.phase !== 'action') return;
        room.applyCure(playerId);
        break;
      }

      case MessageType.EMOTE: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.useEmote(playerId, msg.payload && msg.payload.id);
        break;
      }

      case MessageType.REPAIR_BLOCK: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room) return;
        room.repairBlock(playerId);
        break;
      }

      case MessageType.SELF_DAMAGE_ACTION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room || room.phase !== 'action') return;
        room.applySelfDamage(playerId, msg.payload.objectId, msg.payload.order);
        break;
      }

      case MessageType.MODULE_CARRY:
      case MessageType.MODULE_DROP: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room || room.phase !== 'action') return;
        if (msg.type === MessageType.MODULE_CARRY) room.carryModule(playerId);
        else room.dropModule(playerId);
        break;
      }

      case MessageType.CURATOR_PULSE_ACTION: {
        const room = roomManager.getRoom(currentRoomId);
        if (!room || room.phase !== 'action') return;
        room.applyCuratorPulse(playerId, msg.payload.skill);
        break;
      }

      case MessageType.LEAVE_ROOM: {
        handleLeave();
        break;
      }

      case MessageType.PING: {
        ws.send(encode(MessageType.PONG, {}));
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => handleLeave(false));
  ws.on('error', () => handleLeave(false));

  function handleLeave(force = true) {
    if (!currentRoomId) return;
    const roomIdNow = currentRoomId;
    const room = roomManager.getRoom(roomIdNow);
    if (!room) return;
    const mine = room.players.get(playerId);
    if (!mine || mine.ws !== ws) {
      currentRoomId = null;
      return;
    }
    const finish = () => {
      room.removePlayer(playerId);
      room.broadcast(MessageType.ROOM_UPDATE, { players: room.getPlayersSummary(), hostId: room.hostId });
      roomManager.removeRoomIfEmpty(roomIdNow);
    };
    currentRoomId = null;
    if (!force && room.detachPlayer(playerId, ws, finish)) return;
    finish();
  }
});

const heartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(heartbeatInterval));

// El juego principal (lobby, chat, partida, curar/autodañarse) no depende de
// Postgres: solo lo necesita el login con cuenta (Google/Discord). Si la DB
// no está configurada o no responde, el servidor sigue arriba igual -
// simplemente el login con cuenta no va a funcionar hasta que se resuelva.
ensureReady()
  .then(() => {
    console.log('Base de datos lista (auth con cuenta habilitado).');
  })
  .catch((err) => {
    console.warn(
      'No se pudo inicializar la base de datos, el servidor sigue arriba sin auth con cuenta:',
      err.message
    );
  })
  .finally(() => {
    httpServer.listen(PORT, () => {
      console.log(`Servidor escuchando en puerto ${PORT}`);
    });
  });
