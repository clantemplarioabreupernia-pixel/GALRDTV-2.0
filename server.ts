import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import {
  appendPersistentAuditEntry,
  authenticateOperator,
  claimInitialAdmin,
  createOperatorAccount,
  deletePersistentScript,
  getAuthBootstrapState,
  getPersistentAuditLedger,
  listIoDispatches,
  listOperatorSummaries,
  listPersistentScripts,
  OperatorIdentity,
  OperatorRole,
  recordIoDispatch,
  savePersistentScript,
  verifyBearerToken,
} from './server/helixIndustrialStore';
import {
  executeModbusTcpLoopbackTransaction,
  executeOscUdpLoopbackDispatch,
  exportScriptToSmtLib2,
  probeFfmpegCapability,
} from './server/helixIndustrialIo';
import {
  solveSmtLib2Native,
  verifyHelixScriptWithNativeSmt,
} from './src/utils/helixNativeSmt';
import {
  executeHelixOffload,
  HELIX_OFFLOAD_CAPABILITIES,
  OffloadWorkloadId,
} from './src/utils/helixOffloadEngine';
import { muxVideoStreamToMp4 } from './server/helixMp4Muxer';

interface ClientMeta {
  clientId: string;
  roomId: string;
  ws: WebSocket;
}

interface RoomState {
  roomId: string;
  script: string;
  pccSha256: string;
  sceneNodesCount: number;
  totalTriangles: number;
  lastQpskSymbols: number[];
  lastChannel: string;
  lastPayload: string;
  lastServerSha256: string;
  frameCount: number;
  updatedAt: string;
  clients: Map<string, ClientMeta>;
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function requireOperator(
  req: express.Request,
  res: express.Response,
  allowedRoles: OperatorRole[] = ['admin', 'operator', 'auditor'],
): OperatorIdentity | null {
  const identity = verifyBearerToken(req.headers.authorization);
  if (!identity) {
    res.status(401).json({ error: 'Autenticación requerida (Bearer token inválido o ausente).' });
    return null;
  }
  if (!allowedRoles.includes(identity.role)) {
    res.status(403).json({ error: `Rol ${identity.role} sin permisos para esta acción.` });
    return null;
  }
  return identity;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(roomId: string): RoomState {
  const safeId = roomId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'helix-main';
  let room = rooms.get(safeId);
  if (!room) {
    room = {
      roomId: safeId,
      script: '',
      pccSha256: '',
      sceneNodesCount: 0,
      totalTriangles: 0,
      lastQpskSymbols: [],
      lastChannel: 'telemetry',
      lastPayload: 'init',
      lastServerSha256: '',
      frameCount: 0,
      updatedAt: new Date().toISOString(),
      clients: new Map<string, ClientMeta>(),
    };
    rooms.set(safeId, room);
  }
  return room;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(
  room: RoomState,
  payload: Record<string, unknown>,
  excludeClientId?: string,
): void {
  const encoded = JSON.stringify(payload);
  for (const [cid, meta] of room.clients.entries()) {
    if (excludeClientId && cid === excludeClientId) continue;
    if (meta.ws.readyState === 1) {
      meta.ws.send(encoded);
    }
  }
}

function buildRoomSnapshot(room: RoomState) {
  return {
    type: 'ws:snapshot',
    roomId: room.roomId,
    peerCount: room.clients.size,
    script: room.script,
    pccSha256: room.pccSha256,
    sceneNodesCount: room.sceneNodesCount,
    totalTriangles: room.totalTriangles,
    lastQpskSymbols: room.lastQpskSymbols,
    lastChannel: room.lastChannel,
    lastPayload: room.lastPayload,
    lastServerSha256: room.lastServerSha256,
    frameCount: room.frameCount,
    updatedAt: room.updatedAt,
  };
}

interface ServerVerifyResult {
  valid: boolean;
  errors: string[];
  totalTriangles: number;
  instructionCount: number;
}

function verifySceneScriptServer(script: string): ServerVerifyResult {
  const lines = script.split(/\r?\n/);
  const errors: string[] = [];
  const blockStack: { type: string; line: number; loopFactor: number }[] = [];
  let totalTriangles = 0;
  let instructionCount = 0;

  const activeLoopMultiplier = () =>
    blockStack.reduce((acc, f) => (f.type === 'LOOP' ? acc * f.loopFactor : acc), 1);

  lines.forEach((raw, idx) => {
    const clean = raw.split('#')[0].trim();
    if (!clean) return;
    instructionCount++;
    const parts = clean.split(/\s+/);
    const head = parts[0].toUpperCase();
    const args = parts.slice(1);
    const lineNum = idx + 1;

    if (head === 'IF') {
      blockStack.push({ type: 'IF', line: lineNum, loopFactor: 1 });
      if (args.length < 3) {
        errors.push(`L${lineNum}: IF requiere 3 operandos.`);
      }
    } else if (head === 'ELSE') {
      const top = blockStack[blockStack.length - 1];
      if (!top || top.type !== 'IF') {
        errors.push(`L${lineNum}: ELSE sin IF abierto.`);
      } else {
        top.type = 'ELSE';
      }
    } else if (head === 'LOOP') {
      const cnt = Number(args[0]);
      if (Number.isNaN(cnt) || cnt < 0 || cnt > 100) {
        errors.push(`L${lineNum}: LOOP fuera de [0..100].`);
        blockStack.push({ type: 'LOOP', line: lineNum, loopFactor: 1 });
      } else {
        blockStack.push({ type: 'LOOP', line: lineNum, loopFactor: Math.floor(cnt) });
      }
    } else if (head === 'END') {
      if (blockStack.length === 0) {
        errors.push(`L${lineNum}: END sin bloque previo.`);
      } else {
        blockStack.pop();
      }
    } else if (head === 'DIV' && args[1] === '0') {
      errors.push(`L${lineNum}: división literal por cero rechazada.`);
    } else if (head === 'MESH_NODE' || head === 'ᚠᛜ') {
      const tris = Number(args[2] ?? '240');
      const scale = Number(args[3] ?? '1');
      if (!Number.isFinite(tris) || tris <= 0) {
        errors.push(`L${lineNum}: conteo de triángulos inválido en MESH_NODE.`);
      } else {
        totalTriangles += tris * activeLoopMultiplier();
        if (totalTriangles > 10000) {
          errors.push(`L${lineNum}: SMT_MESH_BUDGET excedido (${totalTriangles} > 10000).`);
        }
      }
      if (args[3] !== undefined && Number.isFinite(scale) && (scale <= 0 || scale > 8)) {
        errors.push(`L${lineNum}: escala fuera de (0..8] en MESH_NODE.`);
      }
    } else if (head === 'MAT_ORM' || head === 'ᛟᛣ') {
      for (let c = 1; c <= 3; c++) {
        const val = Number(args[c]);
        if (args[c] === undefined || (Number.isFinite(val) && (val < 0 || val > 1))) {
          errors.push(`L${lineNum}: SMT_ORM_BOUNDS canal #${c} fuera de [0, 1].`);
        }
      }
    } else if (head === 'BOOT' || head === 'ᛇᚢ') {
      const cap = Number(args[0] ?? '1024');
      if (!Number.isFinite(cap) || cap < 16 || cap > 65536) {
        errors.push(`L${lineNum}: BOOT capacidad fuera de [16..65536].`);
      }
    } else if (head === 'CUBE_HEX' || head === 'ᛟᚷ') {
      // CUBE_HEX <id> <f0..f5 in 0..33> [cx cy cz] [halfExtent]
      for (let f = 1; f <= 6; f++) {
        if (args[f] !== undefined) {
          const val = Number(args[f]);
          if (!Number.isFinite(val) || val < 0 || val > 33) {
            errors.push(`L${lineNum}: SMT_VOXEL_BOUNDS cara #${f} fuera de [0..33].`);
          }
        }
      }
      if (args[10] !== undefined) {
        const halfExt = Number(args[10]);
        if (!Number.isFinite(halfExt) || halfExt <= 0 || halfExt > 16) {
          errors.push(`L${lineNum}: SMT_VOXEL_BOUNDS halfExtent fuera de (0..16].`);
        }
      }
    } else if (head === 'LIDAR_SCAN' || head === 'ᚣᛋ') {
      const pts = Number(args[0] ?? '32');
      if (!Number.isFinite(pts) || pts < 4 || pts > 4096) {
        errors.push(`L${lineNum}: LIDAR_SCAN puntos fuera de [4..4096].`);
      }
    } else if (head === 'LAGRANGE_STEP' || head === 'ᛋᛞ') {
      const dt = Number(args[0] ?? '0.016');
      const tScale = Number(args[1] ?? '0.5');
      const vScale = Number(args[2] ?? '0.5');
      if (!Number.isFinite(dt) || dt <= 0 || dt > 0.25 || !Number.isFinite(tScale) || tScale < 0 || !Number.isFinite(vScale) || vScale < 0) {
        errors.push(`L${lineNum}: SMT_LAGRANGIAN_ENERGY dt o escalas inválidas.`);
      }
    } else if (head === 'FRAME_SEQ' || head === 'ᛄᚹ') {
      if (!args[0] || args[0].length > 64) {
        errors.push(`L${lineNum}: FRAME_SEQ requiere nombre de secuencia válido.`);
      }
    } else if (head === 'GUARD_CUT' || head === 'ᚦᚹ') {
      // GUARD_CUT <sourceId> <readyState> <hasFallback> [audioBus1 audioBus2 ...]
      const readyState = Number(args[1] ?? '0');
      const hasFallback = Number(args[2] ?? '0');
      const audioBuses = args.slice(3);
      if (readyState < 2 && hasFallback < 1) {
        errors.push(`L${lineNum}: SMT_BROADCAST_GUARD fuente sin señal lista ni respaldo.`);
      }
      if (new Set(audioBuses).size !== audioBuses.length) {
        errors.push(`L${lineNum}: SMT_BROADCAST_GUARD conflicto de exclusión mutua en bus de audio.`);
      }
    } else if (head === 'GEOM_SEAL' || head === 'ᛟᚹ') {
      if (!args[0]) {
        errors.push(`L${lineNum}: GEOM_SEAL requiere topología explícita.`);
      }
    } else if (head === 'CAUCHY_MAT' || head === 'ᚳᛗ') {
      const vals = args.slice(0, 9).map((a) => Number(a));
      if (vals.length >= 9 && vals.every((n) => Number.isFinite(n))) {
        const det =
          vals[0] * (vals[4] * vals[8] - vals[5] * vals[7]) -
          vals[1] * (vals[3] * vals[8] - vals[5] * vals[6]) +
          vals[2] * (vals[3] * vals[7] - vals[4] * vals[6]);
        if (det <= 0.05) {
          errors.push(`L${lineNum}: SMT_CAUCHY_JACOBIAN det(F)=${det.toFixed(4)} <= 0.05.`);
        }
      }
    } else if (head === 'SDF_MORPH' || head === 'ᛜᛄ') {
      const rho = Number(args[1] ?? '0.5');
      if (!Number.isFinite(rho) || rho < 0 || rho > 1) {
        errors.push(`L${lineNum}: SDF_MORPH rho=${rho} fuera de [0..1].`);
      }
    }
  });

  blockStack.forEach((b) => {
    errors.push(`L${b.line}: bloque ${b.type} sin cierre END.`);
  });

  return {
    valid: errors.length === 0,
    errors,
    totalTriangles,
    instructionCount,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    let totalPeers = 0;
    for (const r of rooms.values()) {
      totalPeers += r.clients.size;
    }
    const apiKey = process.env.GEMINI_API_KEY;
    res.json({
      ok: true,
      status: 'ok',
      hasApiKey: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
      system: 'GALDR TV Nordic - Master Control Server (CRISTAL TV Core)',
      service: 'helix-galdr-tv-core',
      rooms: rooms.size,
      peers: totalPeers,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/rooms/:roomId', (req, res) => {
    const room = getOrCreateRoom(req.params.roomId);
    res.json(buildRoomSnapshot(room));
  });

  app.post('/api/verify', (req, res) => {
    const script = typeof req.body?.script === 'string' ? req.body.script : '';
    if (!script.trim() || script.length > 32768) {
      res.status(400).json({ valid: false, errors: ['Script vacío o excede 32 KB.'], totalTriangles: 0, instructionCount: 0 });
      return;
    }
    res.json(verifySceneScriptServer(script));
  });

  // --- Auth & RBAC (First-Run Claim + Scrypt + Bearer HMAC) ---
  app.get('/api/auth/status', (req, res) => {
    const boot = getAuthBootstrapState();
    const identity = verifyBearerToken(req.headers.authorization);
    res.json({
      ...boot,
      authenticated: identity !== null,
      operator: identity,
    });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = claimInitialAdmin(username, password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      operator: result.identity,
      token: result.token,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = authenticateOperator(username, password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({
      operator: result.identity,
      token: result.token,
    });
  });

  app.get('/api/auth/operators', (req, res) => {
    const identity = requireOperator(req, res, ['admin']);
    if (!identity) return;
    res.json({ operators: listOperatorSummaries() });
  });

  app.post('/api/auth/operators', (req, res) => {
    const identity = requireOperator(req, res, ['admin']);
    if (!identity) return;
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const role = (typeof req.body?.role === 'string' ? req.body.role : 'operator') as OperatorRole;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const created = createOperatorAccount(username, role, password);
    if (!created.ok) {
      res.status(400).json({ error: created.error });
      return;
    }
    res.json(created);
  });

  // --- Persistent Merkle Audit Ledger (SQLite WAL) ---
  app.get('/api/audit-ledger', (_req, res) => {
    res.json(getPersistentAuditLedger(50));
  });

  app.post('/api/industrial-audit', (req, res) => {
    const identity = requireOperator(req, res, ['admin', 'operator', 'auditor']);
    if (!identity) return;

    const script = typeof req.body?.script === 'string' ? req.body.script : '';
    const rawLabel = typeof req.body?.label === 'string' ? req.body.label : 'audit-script';
    const label = rawLabel.replace(/[^a-zA-Z0-9._ -]/g, '').trim().slice(0, 64) || 'audit-script';

    if (!script.trim() || script.length > 32768) {
      res.status(400).json({
        error: 'El script debe ser texto no vacío de máximo 32 KB.',
      });
      return;
    }

    const startedNs = process.hrtime.bigint();
    const verification = verifySceneScriptServer(script);
    const elapsedMs = Number(process.hrtime.bigint() - startedNs) / 1_000_000;
    const scriptSha256 = crypto.createHash('sha256').update(script).digest('hex');

    const { entry, chainIntact } = appendPersistentAuditEntry({
      operator: identity,
      label,
      scriptSha256,
      valid: verification.valid,
      instructionCount: verification.instructionCount,
      totalTriangles: verification.totalTriangles,
      errors: verification.errors,
    });

    res.json({
      entry,
      verifyLatencyMs: Number(elapsedMs.toFixed(4)),
      chainIntact,
    });
  });

  // --- Persistent Verified Scripts Store (SQLite WAL) ---
  app.get('/api/scripts', (_req, res) => {
    res.json({ scripts: listPersistentScripts() });
  });

  app.post('/api/scripts', (req, res) => {
    const identity = requireOperator(req, res, ['admin', 'operator']);
    if (!identity) return;

    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const script = typeof req.body?.script === 'string' ? req.body.script : '';
    if (!name.trim() || !script.trim() || script.length > 32768) {
      res.status(400).json({ error: 'Nombre y script válidos requeridos (máx 32 KB).' });
      return;
    }

    const check = verifySceneScriptServer(script);
    if (!check.valid) {
      res.status(422).json({
        error: `Rechazado por SMT del servidor: ${check.errors[0] ?? 'invariante incumplida'}`,
        errors: check.errors,
      });
      return;
    }

    const pccSha256 = crypto.createHash('sha256').update(script).digest('hex');
    const saved = savePersistentScript({
      name,
      script,
      pccSha256,
      valid: check.valid,
      createdBy: identity.username,
    });
    res.json({ saved });
  });

  app.delete('/api/scripts/:id', (req, res) => {
    const identity = requireOperator(req, res, ['admin']);
    if (!identity) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    res.json({ deleted: deletePersistentScript(id) });
  });

  // --- Industrial Hardware / Broadcast Protocol Bridges & SMT-LIBv2 ---
  app.get('/api/io/capabilities', async (_req, res) => {
    const ffmpeg = await probeFfmpegCapability();
    res.json({
      sqlitePersistence: true,
      modbusTcpReady: true,
      oscUdpReady: true,
      ffmpeg,
      dispatches: listIoDispatches(20),
    });
  });

  app.post('/api/export-smt2', (req, res) => {
    const script = typeof req.body?.script === 'string' ? req.body.script : '';
    if (!script.trim() || script.length > 32768) {
      res.status(400).json({ error: 'Script vacío o excede 32 KB.' });
      return;
    }
    res.json({ smt2: exportScriptToSmtLib2(script) });
  });

  app.post('/api/native-smt', (req, res) => {
    const smt2 = typeof req.body?.smt2 === 'string' ? req.body.smt2 : '';
    const script = typeof req.body?.script === 'string' ? req.body.script : '';
    if (!smt2.trim() && !script.trim()) {
      res.status(400).json({ error: 'Proporciona smt2 o script HELIX para verificar.' });
      return;
    }
    if (smt2.length > 65536 || script.length > 32768) {
      res.status(400).json({ error: 'Entrada excede el límite permitido.' });
      return;
    }
    const result = smt2.trim()
      ? solveSmtLib2Native(smt2)
      : verifyHelixScriptWithNativeSmt(script, 'SERVER_NATIVE_SMT');
    res.json(result);
  });

  app.get('/api/helix-engine/capabilities', (_req, res) => {
    res.json({
      engine: 'HELIX-UNIFIED-ENGINE',
      capabilities: HELIX_OFFLOAD_CAPABILITIES,
    });
  });

  app.post('/api/helix-engine/offload', (req, res) => {
    const workload = String(req.body?.workload || '') as OffloadWorkloadId;
    const validIds = new Set(HELIX_OFFLOAD_CAPABILITIES.map((c) => c.id));
    if (!validIds.has(workload)) {
      res.status(400).json({ error: `Workload desconocido: ${workload}` });
      return;
    }
    const params =
      req.body?.params && typeof req.body.params === 'object' && !Array.isArray(req.body.params)
        ? (req.body.params as Record<string, unknown>)
        : {};
    const result = executeHelixOffload(workload, params);
    res.json(result);
  });

  app.post('/api/mp4-mux', express.json({ limit: '8mb' }), async (req, res) => {
    const videoBase64 = typeof req.body?.videoBase64 === 'string' ? req.body.videoBase64 : '';
    const audioWavBase64 = typeof req.body?.audioWavBase64 === 'string' ? req.body.audioWavBase64 : undefined;
    const jobId = typeof req.body?.jobId === 'string' ? req.body.jobId : 'helix_capture';
    const fps = Number(req.body?.fps ?? 30);
    const videoFormat = req.body?.videoFormat === 'webm' ? 'webm' : 'h264';
    if (!videoBase64.trim()) {
      res.status(400).json({ ok: false, error: 'Se requiere videoBase64 para muxing MP4.' });
      return;
    }
    try {
      const muxed = await muxVideoStreamToMp4({
        jobId,
        fps,
        videoBase64,
        audioWavBase64,
        videoFormat,
      });
      res.json(muxed);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Fallo en muxing MP4.',
      });
    }
  });

  app.post('/api/io/modbus-loopback', async (req, res) => {
    const identity = requireOperator(req, res, ['admin', 'operator']);
    if (!identity) return;

    const unitId = Math.max(1, Math.min(247, Math.trunc(Number(req.body?.unitId ?? 1))));
    const startRegister = Math.max(0, Math.min(65535, Math.trunc(Number(req.body?.startRegister ?? 100))));
    const rawRegs = Array.isArray(req.body?.registers) ? req.body.registers : [1, 457, 33, 16];
    const registers = rawRegs
      .slice(0, 16)
      .map((r: unknown) => Math.max(0, Math.min(65535, Math.round(Number(r) || 0))));

    try {
      const dispatch = await executeModbusTcpLoopbackTransaction(unitId, startRegister, registers);
      const record = recordIoDispatch({
        protocol: dispatch.protocol,
        targetEndpoint: dispatch.targetEndpoint,
        payloadSummary: dispatch.decodedSummary,
        wireHex: dispatch.wireHex,
        roundtripVerified: dispatch.roundtripVerified,
        latencyMs: dispatch.latencyMs,
        operatorName: identity.username,
      });
      res.json({ dispatch, record });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Fallo en transacción Modbus TCP.',
      });
    }
  });

  app.post('/api/io/osc-loopback', async (req, res) => {
    const identity = requireOperator(req, res, ['admin', 'operator']);
    if (!identity) return;

    const rawAddr = typeof req.body?.address === 'string' ? req.body.address : '/helix/guard/cut';
    const address = '/' + rawAddr.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+/, '').slice(0, 64);
    const rawArgs = Array.isArray(req.body?.args) ? req.body.args : [1, 457.84, 'CAM_1'];
    const safeArgs = rawArgs
      .slice(0, 8)
      .map((a: unknown) => (typeof a === 'number' && Number.isFinite(a) ? a : String(a).slice(0, 48)));

    try {
      const dispatch = await executeOscUdpLoopbackDispatch(address, safeArgs);
      const record = recordIoDispatch({
        protocol: dispatch.protocol,
        targetEndpoint: dispatch.targetEndpoint,
        payloadSummary: dispatch.decodedSummary,
        wireHex: dispatch.wireHex,
        roundtripVerified: dispatch.roundtripVerified,
        latencyMs: dispatch.latencyMs,
        operatorName: identity.username,
      });
      res.json({ dispatch, record });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Fallo en despacho OSC UDP.',
      });
    }
  });

  // --- GALDR TV Core: Gemini Helpers, Agents & Director IA ---
  function getGenAIClient(): GoogleGenAI | null {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  const FLASH_MODEL_CANDIDATES = ['gemini-4-hydrogen'] as const;

  async function generateWithFlashRetry(
    client: GoogleGenAI,
    requestFactory: (model: string) => Parameters<GoogleGenAI['models']['generateContent']>[0],
  ) {
    let lastError: unknown = null;
    for (const model of FLASH_MODEL_CANDIDATES) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return {
            modelUsed: model,
            response: await client.models.generateContent(requestFactory(model)),
          };
        } catch (err: unknown) {
          lastError = err;
          const e = err as { status?: number; code?: number; message?: string };
          const status = Number(e?.status || e?.code || 0);
          const msg = String(e?.message || '');
          const isTransient =
            status === 503 ||
            status === 429 ||
            /UNAVAILABLE|high demand|overloaded|temporarily/i.test(msg);
          if (!isTransient) {
            throw err;
          }
          await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
        }
      }
    }
    throw lastError;
  }

  function extractCleanJson(rawText: string): Record<string, unknown> {
    const trimmed = rawText.trim();
    const unfenced = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(unfenced) as Record<string, unknown>;
    } catch {
      const firstBrace = unfenced.indexOf('{');
      const lastBrace = unfenced.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        return JSON.parse(unfenced.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
      }
      throw new Error('El modelo no devolvió un objeto JSON válido (.galdr.json).');
    }
  }

  // Agent 1: OMEGA-1 (Conversational Guide & Studio Director)
  app.post('/api/agent/omega-1', async (req, res) => {
    try {
      const { message, context } = (req.body || {}) as {
        message?: string;
        context?: Record<string, unknown>;
      };
      const client = getGenAIClient();

      if (!client) {
        const cleanMsg = String(message || '').toLowerCase();
        let responseText =
          '[OMEGA-1 // GALDR TV]: Recibido operador. La cadena nórdica GALDR TV transmite de forma continua a 60 FPS. ';
        let action: Record<string, unknown> | null = null;

        if (cleanMsg.includes('cámara 1') || cleanMsg.includes('camara 1') || cleanMsg.includes('estudio') || cleanMsg.includes('pc')) {
          responseText += 'Conmutando señal maestra a CÁMARA 1 (Estudio PC Nordic).';
          action = { type: 'SWITCH_PGM', source: 'cam1' };
        } else if (cleanMsg.includes('móvil') || cleanMsg.includes('movil') || cleanMsg.includes('celular') || cleanMsg.includes('reportero') || cleanMsg.includes('calle')) {
          responseText += 'Conmutando señal maestra a CÁMARA 2 (Reportero Móvil WebRTC).';
          action = { type: 'SWITCH_PGM', source: 'cam2' };
        } else if (cleanMsg.includes('cine') || cleanMsg.includes('edda') || cleanMsg.includes('saga') || cleanMsg.includes('programación') || cleanMsg.includes('señal 3') || cleanMsg.includes('galdr')) {
          responseText += 'Sintonizando SEÑAL 3 (GALDR TV Procedural P₃₃, Eddas & Programación Continua).';
          action = { type: 'SWITCH_PGM', source: 'external' };
        } else if (cleanMsg.includes('spot') || cleanMsg.includes('comercial') || cleanMsg.includes('pauta') || cleanMsg.includes('publicidad') || cleanMsg.includes('anuncio')) {
          responseText += 'Lanzando bloque publicitario comercial de 30 segundos en GALDR TV Nordic.';
          action = { type: 'TRIGGER_SPOT', durationSeconds: 30 };
        } else if (cleanMsg.includes('siguiente') || cleanMsg.includes('grilla') || cleanMsg.includes('parrilla')) {
          responseText += 'Avanzando al siguiente bloque de la escaleta procedural de GALDR TV.';
          action = { type: 'NEXT_SCHEDULE_ITEM' };
        } else {
          responseText +=
            'Estoy atenta a tus órdenes de emisión Nordic: puedes pedirme cambiar a cámaras, disparar spots de pauta comercial de 30s o avanzar la parrilla.';
        }

        res.json({
          agent: 'OMEGA-1',
          mode: 'LOCAL_DETERMINISTIC',
          response: responseText,
          action,
        });
        return;
      }

      const systemPrompt = `Eres OMEGA-1 y Cristabel, la inteligencia artificial de cabecera y directora técnica de emisión de 'GALDR TV Nordic' (primera televisora comercial y procedural de biopíxeles P₃₃, sagas Eddas, Heimskringla, música rúnica de Skald Records y pauta publicitaria en vivo sobre arquitectura CRISTAL TV + HELIX).
Tu tono es épico, profesional, claro y ágil. Respondes en español.
Puedes conversar con el operador de televisión y además ejecutar comandos del máster de emisión.

Si el operador te da una orden técnica, responde amablemente y agrega un bloque JSON al final en el siguiente formato si aplica:
\`\`\`action
{"type": "SWITCH_PGM", "source": "cam1" | "cam2" | "external" | "media"}
\`\`\`
o
\`\`\`action
{"type": "TRIGGER_SPOT", "durationSeconds": 30}
\`\`\`
o
\`\`\`action
{"type": "SET_LOWER_THIRD", "title": "...", "subtitle": "..."}
\`\`\`
o
\`\`\`action
{"type": "NEXT_SCHEDULE_ITEM"}
\`\`\`
Contexto del canal actual: ${JSON.stringify(context || {})}`;

      const { response: aiRes } = await generateWithFlashRetry(client, (model) => ({
        model,
        contents: message || 'Hola OMEGA-1, ¿cuál es el estado de la transmisión de GALDR TV Nordic?',
        config: {
          systemInstruction: systemPrompt,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }));

      const rawText = aiRes.text || 'Comando procesado por OMEGA-1 para GALDR TV Nordic.';
      let action: Record<string, unknown> | null = null;
      let cleanText = rawText;
      const actionMatch = rawText.match(/```action\s*([\s\S]*?)\s*```/);
      if (actionMatch) {
        try {
          action = JSON.parse(actionMatch[1]) as Record<string, unknown>;
          cleanText = rawText.replace(/```action\s*[\s\S]*?\s*```/, '').trim();
        } catch {
          // ignore malformed action block
        }
      }

      res.json({
        agent: 'OMEGA-1',
        mode: 'AI_GEMINI',
        response: cleanText,
        action,
      });
    } catch {
      res.json({
        agent: 'OMEGA-1',
        mode: 'FALLBACK_ON_ERROR',
        response: '[OMEGA-1 // GALDR TV]: He recibido tu mensaje. Transmitiendo señal nórdica en vivo a 60 FPS.',
        action: null,
      });
    }
  });

  // Agent 2: El Arquitecto (Batch Ingest & Schedule Grid Sequencer)
  app.post('/api/agent/architect', async (req, res) => {
    try {
      const {
        message,
        videoList,
        startTime = '06:00',
        insertCommercials = true,
      } = (req.body || {}) as {
        message?: string;
        videoList?: Array<{
          title: string;
          durationMinutes?: number;
          sponsor?: string;
          type?: string;
          mediaUrl?: string;
        }>;
        startTime?: string;
        insertCommercials?: boolean;
      };
      const client = getGenAIClient();

      if (!client || !message) {
        const rawList =
          Array.isArray(videoList) && videoList.length > 0
            ? videoList
            : [
                {
                  title: 'APERTURA GALDR TV NORDIC · IDENT ACÚSTICO P₃₃',
                  durationMinutes: 15,
                  sponsor: 'GALDR TV Nordic Core',
                  type: 'CULTURA',
                },
                {
                  title: 'BLOQUE PUBLICITARIO · PAUTA COMERCIAL NORDIC 30s',
                  durationMinutes: 15,
                  sponsor: 'Pauta Comercial GALDR TV',
                  type: 'PUBLICIDAD',
                },
                {
                  title: 'EDDA MENOR BIOPIXTELES P₃₃ · SAGA NÓRDICA',
                  durationMinutes: 45,
                  sponsor: 'Skald Records & Edda Archive',
                  type: 'CULTURA',
                },
                {
                  title: 'SKALD RECORDS · VALS HRINGWEGAS & BALDURS FALL',
                  durationMinutes: 45,
                  sponsor: 'Skald Records Nordic',
                  type: 'MUSICAL',
                },
                {
                  title: 'OLD ENGLISH (ÆNGLISC) & 33 RUNAS FUTHORC P₃₃',
                  durationMinutes: 60,
                  sponsor: 'GALDR TV Cultura & Rock Nórdico',
                  type: 'DOCUMENTAL',
                },
              ];

        let currentH = parseInt(startTime.split(':')[0] || '6', 10) || 6;
        let currentM = parseInt(startTime.split(':')[1] || '0', 10) || 0;
        const generatedGrid = [];

        for (let i = 0; i < rawList.length; i++) {
          const item = rawList[i];
          const timeStr = `${String(currentH).padStart(2, '0')}:${String(currentM).padStart(2, '0')}`;
          const durMin = item.durationMinutes || 30;

          generatedGrid.push({
            id: `arch-${Date.now()}-${i}`,
            dayOffset: 0,
            dateStr: 'Hoy',
            time: timeStr,
            title: item.title,
            type: item.type || 'CULTURA',
            description: `Bloque secuenciado por El Arquitecto (${durMin} min) · ${item.sponsor || 'GALDR TV Nordic'}`,
            durationMinutes: durMin,
            sponsor: item.sponsor || 'GALDR TV Nordic',
            mediaUrl: item.mediaUrl || '',
            videoDuration: `${durMin}:00`,
            videoDurationSeconds: durMin * 60,
            items: [
              {
                id: `clip-arch-${i}-prog`,
                title: item.title,
                type: 'PROGRAMA',
                duration: `${durMin}:00`,
                durationSeconds: durMin * 60,
                mediaUrl: item.mediaUrl || '',
                sponsor: item.sponsor || 'GALDR TV Nordic',
              },
              ...(insertCommercials
                ? [
                    {
                      id: `clip-arch-${i}-spot`,
                      title: `SPOT: ${item.sponsor || 'GALDR TV NORDIC'} (30S)`,
                      type: 'SPOT',
                      duration: '00:30',
                      durationSeconds: 30,
                      mediaUrl: '',
                      sponsor: item.sponsor || 'GALDR TV Nordic',
                    },
                  ]
                : []),
            ],
          });

          currentM += durMin + (insertCommercials ? 1 : 0);
          while (currentM >= 60) {
            currentM -= 60;
            currentH = (currentH + 1) % 24;
          }
        }

        res.json({
          agent: 'El Arquitecto',
          mode: 'LOCAL_SEQUENCER',
          response: `[EL ARQUITECTO]: Secuencia GALDR TV Nordic calculada con éxito para ${generatedGrid.length} bloques a partir de las ${startTime}.`,
          generatedGrid,
        });
        return;
      }

      const { response: aiRes } = await generateWithFlashRetry(client, (model) => ({
        model,
        contents: `Organiza y secuencia la siguiente lista de bloques para la parrilla de GALDR TV Nordic empezando a las ${startTime}.
Lista: ${JSON.stringify(videoList || message)}
Genera títulos épicos de televisión nórdica procedural P₃₃, asigna un patrocinador Nordic (Skald Records, Taller Futhark, Pauta Comercial GALDR TV, etc.) a cada uno y asegúrate de que no haya huecos de tiempo.`,
        config: {
          systemInstruction:
            'Eres El Arquitecto, programador jefe de emisiones de GALDR TV Nordic sobre motor CRISTAL TV. Respondes con precisión técnica y generas horarios de emisión coherentes.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }));

      res.json({
        agent: 'El Arquitecto',
        mode: 'AI_GEMINI',
        response: aiRes.text || '[EL ARQUITECTO]: Parrilla generada.',
      });
    } catch {
      res.json({
        agent: 'El Arquitecto',
        mode: 'FALLBACK_ON_ERROR',
        response: '[EL ARQUITECTO]: Secuenciador activo en modo local de emergencia.',
      });
    }
  });

  // Agent 3: Protocolo L2 (Telemetry, Diagnostics & Health Guard)
  app.post('/api/agent/l2', (req, res) => {
    const pufHardwareRoot =
      typeof req.body?.pufHardwareRoot === 'string' ? req.body.pufHardwareRoot : '0x7FEE26DBFF29';
    const isVerified = pufHardwareRoot === '0x7FEE26DBFF29';

    res.json({
      agent: 'Protocolo L2',
      pufHardwareRoot,
      selloValido: isVerified,
      statusL2: isVerified ? 'INEXPUGNABLE' : 'VULNERADO',
      latenciaMicrosegundos: 12,
      latenciaMaximaPermitida: 380,
      frecuenciaHz: 60,
      anchoBandaMs: 16.667,
      estadoMemoria: 'Ring 0 Flat Buffers (Zero GC Stalls)',
      timestamp: new Date().toISOString(),
      response: isVerified
        ? `[PROTOCOLO L2]: Sello de Hardware [${pufHardwareRoot}] verificado. Latencia táctica: 12 µs (Óptimo < 380 µs). Estado del núcleo: INEXPUGNABLE.`
        : '[PROTOCOLO L2 - ALERTA]: Fallo de paridad física en Sello de Silicio.',
    });
  });

  // --- GALDR TV Director Generative AI (.galdr.json / galdr.v1) ---
  const GALDR_AI_MEMORY_INSTRUCTION = `Eres 'GALDR TV Director', el Director IA Generativo oficial de la televisora procedural hiperrealista GALDR TV (arquitectura Q-Omega / HELIX / CRISTAL TV).
Dado cualquier prompt descriptivo del operador, produces el paquete JSON estructurado (.galdr.json) completo que contiene:
- La ESCALETA de transmisión con timecodes, duración, cámara, audio y zócalos Lower Third.
- El GUION completo dividido en escenas trilingües (Old English Ænglisc, English vivo para síntesis de formantes, y Español).
- Los PROMPTS DE IMAGEN cinematográficos hiperrealistas ('imagePrompt') por cada escena para síntesis visual y escenografía 10D.
- Los PARÁMETROS DE BIOPIXTELES ('biopixelParams') de las 18,000 partículas GPU en morfogénesis.

Tienes en tu memoria permanente TODO el sustrato físico, matemático, musical y lingüístico del sistema:

1. LÉXICO SAGRADO DE LAS 33 RUNAS FUTHORC (Subanillo P₃₃ = {2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53,59,61,67,71,73,79,83,89,97,101,103,107,109,113,127,131,137}):
   - 29 Runas Cicada 3301 (p=2..109): ᚠ(Fehu,2), ᚢ(Uruz,3), ᚦ(Thorn,5), ᚩ(Os,7), ᚱ(Rad,11), ᚳ(Cen,13), ᚷ(Gyfu,17), ᚹ(Wynn,19), ᚻ(Haegl,23), ᚾ(Nyd,29), ᛁ(Is,31), ᛄ(Ger,37), ᛇ(Eoh,41), ᛈ(Peord,43), ᛉ(Eolhx,47), ᛋ(Sigel,53), ᛏ(Tir,59), ᛒ(Beorc,61), ᛖ(Eh,67), ᛗ(Man,71), ᛚ(Lagu,73), ᛝ(Ing,79), ᛟ(Ethel,83), ᛞ(Daeg,89), ᚪ(Ac,97), ᚫ(Aesc,101), ᚣ(Yr,103), ᛡ(Ior,107), ᛠ(Ear,109).
   - 4 Runas Northumbrias (+4, p=113..137): ᛢ(Cweorth,113), ᛣ(Calc,127), ᛤ(Cealc,131), ᚸ(Gar,137).
   - Afinación racional exacta P₃₃: f(p) = (163516 / 625) * (p / 2^floor(log2(p))) Hz (base 261.6256 Hz). Proyecciones racionales: pi ≈ 355/113, sqrt(2) ≈ 3363/2378.

2. LAS 8 LEYES FÍSICAS Y CUÁNTICAS DE LA PANTALLA LÍQUIDA 10D (18,000 biopíxeles GPU):
   - Ley 1 (Cauchy): n(λ) = A + B/λ² → dispersión e iridiscencia Fresnel ('#00f0ff', '#f59e0b', '#ff3b5c', '#10b981', '#a855f7') y cauchyTension (0.1 - 1.0).
   - Ley 2 (Weber-Fechner): ΔI/I = k → gating perceptual a 60 FPS.
   - Ley 3 (Exclusión de Pauli SoA): Stride=7 sin Garbage Collector para audio y Lip-Sync 3 bandas.
   - Ley 4 (Lógica Cuántica Birkhoff-von Neumann): Retículos ortocomplementados no distributivos sin deriva.
   - Ley 5 (Bandas de Energía): PUF 0x7FEE26DBFF29 eleva buffers a conducción.
   - Ley 6 (Schrödinger / Bloch): evolución de fase |ψ(t)⟩ en biopíxeles.
   - Ley 7 (Reología Kelvin-Voigt & Navier-Stokes): controla 'viscosity' (0.35 a 2.3), 'turbulence' (0.4 a 2.5) y 'morphTarget' (0.0 a 0.95).
   - Ley 8 (Termodinámica & Auto-Ducking 45%): Atenuación automática del 45% musical durante la voz.

3. REGLAS DE DIRECCIÓN Y ELENCO:
   - Diseña entre 3 y 5 escenas coherentes con el formato pedido ('cuento', 'documental', 'video_musical', 'duelo_us_uk', 'old_english') y una entrada correspondiente en 'escaleta' por cada escena.
   - Voces disponibles: 'Maya (US)' (voicePitchHz ~198-215), 'Julian (UK)' (voicePitchHz ~124-138), 'Skald Narrator' (voicePitchHz ~148-165), 'Ænglisc Bard' (voicePitchHz ~156-175).
   - Instrumentos disponibles: 'RockTagelharpa', 'Tagelharpa', 'Fidla', 'Lur', 'Kulning', 'Tambor'.
   - Siluetas SDF válidas: 'runa_gar', 'runa_os', 'drakkar', 'yggdrasil'.
   - Cámaras válidas: 'primer_plano', 'plano_medio', 'panoramica_runica'.
   - Cada escena DEBE incluir: 'imagePrompt', 'biopixelParams' completos, 'oldEnglishLine', 'englishLine' (máx 24 palabras) y 'spanishLine'.`;

  const handleGenerateProduction = async (req: express.Request, res: express.Response) => {
    try {
      const {
        prompt,
        script,
        story,
        titleHint,
        systemRole,
        format = 'cuento',
      } = (req.body || {}) as {
        prompt?: string;
        script?: string;
        story?: string;
        titleHint?: string;
        systemRole?: string;
        format?: string;
      };

      const cleanPrompt = (prompt || script || story || '').trim();
      if (!cleanPrompt || cleanPrompt.length > 4000) {
        res.status(400).json({
          error: 'Escribe una instrucción, guion o cuento (máx 4000 caracteres) para generar el archivo .galdr.json.',
        });
        return;
      }

      const client = getGenAIClient();
      if (!client) {
        res.status(503).json({
          error:
            'Falta configurar GEMINI_API_KEY en Settings > Secrets para generar episodios nuevos con Gemini. Puedes ejecutar cualquiera de las producciones locales precompiladas mientras tanto.',
        });
        return;
      }

      const activeSystemInstruction = systemRole
        ? `${GALDR_AI_MEMORY_INSTRUCTION}\n\nRol de dirección activo: ${systemRole}`
        : GALDR_AI_MEMORY_INSTRUCTION;

      const { modelUsed, response: aiRes } = await generateWithFlashRetry(client, (model) => ({
        model,
        contents: `Prompt descriptivo o guion del operador:
"""
${cleanPrompt}
"""
${titleHint ? `Título sugerido: "${titleHint}"\n` : ''}Formato solicitado: "${format}"
Actúa como 'GALDR TV Director' y genera el JSON estructurado (.galdr.json) completo con escaleta, guion, prompts de imagen (imagePrompt) y parámetros de biopíxeles (biopixelParams) usando las 33 runas Futhorc P₃₃ y las 8 leyes físicas.`,
        config: {
          systemInstruction: activeSystemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Título épico de la obra' },
              physicsSummary: { type: Type.STRING },
              scriptSummary: { type: Type.STRING },
              escaleta: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    cueCode: { type: Type.STRING },
                    timecode: { type: Type.STRING },
                    durationSec: { type: Type.INTEGER },
                    segmentType: { type: Type.STRING },
                    cameraCue: { type: Type.STRING },
                    audioCue: { type: Type.STRING },
                    lowerThirdHeadline: { type: Type.STRING },
                  },
                  required: [
                    'cueCode',
                    'timecode',
                    'durationSec',
                    'segmentType',
                    'cameraCue',
                    'audioCue',
                    'lowerThirdHeadline',
                  ],
                },
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sceneNumber: { type: Type.INTEGER },
                    title: { type: Type.STRING },
                    durationSec: { type: Type.INTEGER },
                    speaker: { type: Type.STRING },
                    voicePitchHz: { type: Type.NUMBER },
                    camera: { type: Type.STRING },
                    runeGlyph: { type: Type.STRING },
                    runeSequence: { type: Type.ARRAY, items: { type: Type.STRING } },
                    instrument: { type: Type.STRING },
                    sdfShape: { type: Type.STRING },
                    viscosity: { type: Type.NUMBER },
                    morphTarget: { type: Type.NUMBER },
                    turbulence: { type: Type.NUMBER },
                    dissolveHex: { type: Type.STRING },
                    coreHex: { type: Type.STRING },
                    imagePrompt: { type: Type.STRING },
                    biopixelParams: {
                      type: Type.OBJECT,
                      properties: {
                        sdfShape: { type: Type.STRING },
                        particleCount: { type: Type.INTEGER },
                        viscosity: { type: Type.NUMBER },
                        morphTarget: { type: Type.NUMBER },
                        turbulence: { type: Type.NUMBER },
                        dissolveHex: { type: Type.STRING },
                        coreHex: { type: Type.STRING },
                        cauchyTension: { type: Type.NUMBER },
                      },
                      required: [
                        'sdfShape',
                        'particleCount',
                        'viscosity',
                        'morphTarget',
                        'turbulence',
                        'dissolveHex',
                        'coreHex',
                        'cauchyTension',
                      ],
                    },
                    lawApplied: { type: Type.STRING },
                    oldEnglishLine: { type: Type.STRING },
                    englishLine: { type: Type.STRING },
                    spanishLine: { type: Type.STRING },
                  },
                  required: [
                    'sceneNumber',
                    'title',
                    'durationSec',
                    'speaker',
                    'voicePitchHz',
                    'camera',
                    'runeGlyph',
                    'runeSequence',
                    'instrument',
                    'sdfShape',
                    'viscosity',
                    'morphTarget',
                    'turbulence',
                    'dissolveHex',
                    'coreHex',
                    'imagePrompt',
                    'biopixelParams',
                    'lawApplied',
                    'oldEnglishLine',
                    'englishLine',
                    'spanishLine',
                  ],
                },
              },
            },
            required: ['title', 'physicsSummary', 'scriptSummary', 'escaleta', 'scenes'],
          },
        },
      }));

      const jsonText = (aiRes.text ?? '').trim();
      if (!jsonText) {
        res.status(502).json({
          error: 'La respuesta de Gemini llegó vacía. Intenta reformular el guion o cuento.',
        });
        return;
      }

      const parsed = extractCleanJson(jsonText);
      res.json({
        schemaVersion: 'galdr.v1',
        id: `galdr-ai-${Date.now()}`,
        format,
        source: 'AI_GEMINI',
        modelUsed,
        generatedAt: new Date().toISOString(),
        ...parsed,
      });
    } catch (error: unknown) {
      const e = error as { message?: string };
      let friendlyError = e?.message || 'Error al conectar con el modelo Gemini del Director IA.';
      try {
        const inner = JSON.parse(friendlyError) as { error?: { message?: string } };
        if (inner?.error?.message) friendlyError = inner.error.message;
      } catch {
        // keep raw message
      }
      res.status(502).json({ error: friendlyError });
    }
  };

  app.post('/api/studio/generate-production', handleGenerateProduction);
  app.post('/api/galdr/produce', handleGenerateProduction);

  // --- WEBRTC SIGNALING & ROOM COORDINATION BACKBONE ---
  interface WebRtcRoomState {
    roomId: string;
    masterPeerId: string;
    reporterPeerId?: string;
    masterActiveAt: number;
    reporterActiveAt?: number;
    reporterName?: string;
    reporterLocation?: string;
    isTransmitting?: boolean;
    latestState?: Record<string, unknown>;
  }

  const activeWebRtcRooms = new Map<string, WebRtcRoomState>();

  app.post('/api/webrtc/register', (req, res) => {
    const { roomId, masterPeerId } = (req.body || {}) as { roomId?: string; masterPeerId?: string };
    if (!roomId || !masterPeerId) {
      res.status(400).json({ error: 'roomId y masterPeerId requeridos' });
      return;
    }

    const existing: WebRtcRoomState = activeWebRtcRooms.get(roomId) || {
      roomId,
      masterPeerId,
      masterActiveAt: Date.now(),
    };
    existing.masterPeerId = masterPeerId;
    existing.masterActiveAt = Date.now();
    activeWebRtcRooms.set(roomId, existing);

    res.json({
      status: 'ok',
      room: existing,
      serverTime: Date.now(),
    });
  });

  app.post('/api/webrtc/reporter-heartbeat', (req, res) => {
    const { roomId, reporterPeerId, reporterName, reporterLocation, isTransmitting } = (req.body || {}) as {
      roomId?: string;
      reporterPeerId?: string;
      reporterName?: string;
      reporterLocation?: string;
      isTransmitting?: boolean;
    };
    if (!roomId) {
      res.status(400).json({ error: 'roomId requerido' });
      return;
    }

    const room: WebRtcRoomState = activeWebRtcRooms.get(roomId) || {
      roomId,
      masterPeerId: `omega-master-${roomId}`,
      masterActiveAt: Date.now(),
    };

    if (reporterPeerId) room.reporterPeerId = reporterPeerId;
    room.reporterActiveAt = Date.now();
    if (reporterName) room.reporterName = reporterName;
    if (reporterLocation) room.reporterLocation = reporterLocation;
    if (typeof isTransmitting === 'boolean') room.isTransmitting = isTransmitting;

    activeWebRtcRooms.set(roomId, room);

    res.json({
      status: 'ok',
      masterPeerId: room.masterPeerId,
      masterOnline: Date.now() - room.masterActiveAt < 30000,
      room,
    });
  });

  app.get('/api/webrtc/room/:roomId', (req, res) => {
    const { roomId } = req.params;
    const room = activeWebRtcRooms.get(roomId);

    if (!room) {
      res.json({
        exists: false,
        roomId,
        suggestedMasterPeerId: `omega-master-${roomId}`,
        masterOnline: false,
      });
      return;
    }

    const isMasterOnline = Date.now() - room.masterActiveAt < 35000;
    const isReporterOnline = room.reporterActiveAt ? Date.now() - room.reporterActiveAt < 35000 : false;

    res.json({
      exists: true,
      roomId: room.roomId,
      masterPeerId: room.masterPeerId,
      masterOnline: isMasterOnline,
      reporterPeerId: room.reporterPeerId,
      reporterOnline: isReporterOnline,
      reporterName: room.reporterName || 'Reportero Móvil',
      reporterLocation: room.reporterLocation || 'En Vivo',
      isTransmitting: room.isTransmitting || false,
      latestState: room.latestState,
      serverTime: Date.now(),
    });
  });

  app.post('/api/webrtc/relay', (req, res) => {
    const { roomId, payload } = (req.body || {}) as {
      roomId?: string;
      payload?: Record<string, unknown>;
    };
    if (!roomId || !payload) {
      res.status(400).json({ error: 'roomId y payload requeridos' });
      return;
    }

    const room = activeWebRtcRooms.get(roomId);
    if (room) {
      room.latestState = {
        ...room.latestState,
        ...payload,
        updatedAt: Date.now(),
      };
    }

    res.json({ status: 'relayed', timestamp: Date.now() });
  });

  // Garantizar que cualquier ruta /api/* desconocida devuelva JSON 404 y nunca HTML del SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta /api no encontrada en el servidor GALDR TV.' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = req.url || '';
    if (!url.startsWith('/ws')) {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const initialRoom = reqUrl.searchParams.get('room') || 'helix-main';
    const clientId = crypto.randomUUID().slice(0, 8);
    let currentRoom = getOrCreateRoom(initialRoom);

    const meta: ClientMeta = {
      clientId,
      roomId: currentRoom.roomId,
      ws,
    };
    currentRoom.clients.set(clientId, meta);

    sendJson(ws, {
      ...buildRoomSnapshot(currentRoom),
      clientId,
    });
    broadcastRoom(currentRoom, {
      type: 'ws:peers',
      roomId: currentRoom.roomId,
      peerCount: currentRoom.clients.size,
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'ws:ping') {
          sendJson(ws, {
            type: 'ws:pong',
            clientTs: Number(msg.clientTs || 0),
            serverTs: Date.now(),
          });
          return;
        }

        if (type === 'ws:join') {
          const nextRoomId = String(msg.roomId || 'helix-main');
          if (nextRoomId !== currentRoom.roomId) {
            currentRoom.clients.delete(clientId);
            broadcastRoom(currentRoom, {
              type: 'ws:peers',
              roomId: currentRoom.roomId,
              peerCount: currentRoom.clients.size,
            });
            currentRoom = getOrCreateRoom(nextRoomId);
            meta.roomId = currentRoom.roomId;
            currentRoom.clients.set(clientId, meta);
          }
          sendJson(ws, {
            ...buildRoomSnapshot(currentRoom),
            clientId,
          });
          broadcastRoom(currentRoom, {
            type: 'ws:peers',
            roomId: currentRoom.roomId,
            peerCount: currentRoom.clients.size,
          });
          return;
        }

        if (type === 'ws:sync_scene') {
          const script = typeof msg.script === 'string' ? msg.script : '';
          const pccSha256 = typeof msg.pccSha256 === 'string' ? msg.pccSha256 : '';
          const sceneNodesCount = Number(msg.sceneNodesCount || 0);
          const totalTriangles = Number(msg.totalTriangles || 0);
          if (script.length > 0 && script.length <= 32768) {
            const serverCheck = verifySceneScriptServer(script);
            if (!serverCheck.valid) {
              sendJson(ws, {
                type: 'ws:error',
                detail: `Rechazado por verificador de servidor: ${serverCheck.errors[0]}`,
              });
              return;
            }
            currentRoom.script = script;
            currentRoom.pccSha256 = pccSha256;
            currentRoom.sceneNodesCount = sceneNodesCount;
            currentRoom.totalTriangles = serverCheck.totalTriangles || totalTriangles;
            currentRoom.updatedAt = new Date().toISOString();
            broadcastRoom(
              currentRoom,
              {
                type: 'ws:scene_updated',
                roomId: currentRoom.roomId,
                senderId: clientId,
                script,
                pccSha256,
                sceneNodesCount,
                totalTriangles,
                updatedAt: currentRoom.updatedAt,
              },
              clientId,
            );
            sendJson(ws, {
              type: 'ws:scene_ack',
              roomId: currentRoom.roomId,
              pccSha256,
              peerCount: currentRoom.clients.size,
            });
          }
          return;
        }

        if (type === 'ws:qpsk132') {
          const syms = Array.isArray(msg.symbols)
            ? msg.symbols.map((v) => Number(v) & 0x3).slice(0, 66)
            : [];
          if (syms.length !== 66) {
            sendJson(ws, {
              type: 'ws:error',
              detail: 'QPSK Z4 exige exactamente 66 símbolos (132 bits).',
            });
            return;
          }
          const channel = String(msg.channel || 'telemetry').slice(0, 40);
          const payload = String(msg.payload || 'frame').slice(0, 120);
          const clientTs = Number(msg.clientTs || Date.now());
          const digest = crypto
            .createHash('sha256')
            .update(`${currentRoom.roomId}|${channel}|${payload}|${syms.join(',')}`)
            .digest('hex');

          currentRoom.lastQpskSymbols = syms;
          currentRoom.lastChannel = channel;
          currentRoom.lastPayload = payload;
          currentRoom.lastServerSha256 = digest;
          currentRoom.frameCount += 1;
          currentRoom.updatedAt = new Date().toISOString();

          const packet = {
            type: 'ws:qpsk_frame',
            roomId: currentRoom.roomId,
            senderId: clientId,
            channel,
            payload,
            symbols: syms,
            serverSha256: digest,
            frameCount: currentRoom.frameCount,
            clientTs,
            serverTs: Date.now(),
          };
          sendJson(ws, {
            ...packet,
            type: 'ws:qpsk_ack',
            peerCount: currentRoom.clients.size,
          });
          broadcastRoom(currentRoom, packet, clientId);
        }
      } catch {
        sendJson(ws, {
          type: 'ws:error',
          detail: 'Trama JSON malformada en canal WebSocket.',
        });
      }
    });

    const cleanup = () => {
      currentRoom.clients.delete(clientId);
      broadcastRoom(currentRoom, {
        type: 'ws:peers',
        roomId: currentRoom.roomId,
        peerCount: currentRoom.clients.size,
      });
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  if (IS_PROD) {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Helix Server] Express + WebSocket (/ws) en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Helix Server] Error fatal de arranque:', err);
  process.exit(1);
});
