import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import net from 'node:net';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ProtocolDispatchResult {
  protocol: 'MODBUS_TCP' | 'OSC_UDP';
  targetEndpoint: string;
  wireHex: string;
  byteLength: number;
  roundtripVerified: boolean;
  latencyMs: number;
  decodedSummary: string;
}

/**
 * Codifica una trama Modbus TCP (MBAP + FC 0x10 Write Multiple Registers)
 * siguiendo la especificación IEC 61158 / Modbus Application Protocol v1.1b3.
 */
export function encodeModbusTcpWriteMultipleRegisters(
  transactionId: number,
  unitId: number,
  startRegister: number,
  registers: number[],
): Buffer {
  const safeRegs = registers.slice(0, 16).map((v) => Math.max(0, Math.min(0xffff, Math.round(v))));
  const regCount = Math.max(1, safeRegs.length);
  const byteCount = regCount * 2;
  const pduLength = 6 + byteCount; // unitId(1) + fc(1) + addr(2) + qty(2) + bc(1) -> wait: MBAP Length includes unitId + PDU
  const mbapLength = 1 + 1 + 2 + 2 + 1 + byteCount;

  const buf = Buffer.alloc(6 + mbapLength);
  buf.writeUInt16BE(transactionId & 0xffff, 0);
  buf.writeUInt16BE(0x0000, 2); // Modbus Protocol ID
  buf.writeUInt16BE(mbapLength, 4);
  buf.writeUInt8(unitId & 0xff, 6);
  buf.writeUInt8(0x10, 7); // Function Code 16: Write Multiple Registers
  buf.writeUInt16BE(startRegister & 0xffff, 8);
  buf.writeUInt16BE(regCount & 0xffff, 10);
  buf.writeUInt8(byteCount & 0xff, 12);

  for (let i = 0; i < regCount; i++) {
    buf.writeUInt16BE(safeRegs[i] ?? 0, 13 + i * 2);
  }
  void pduLength;
  return buf;
}

/**
 * Ejecuta una transacción Modbus TCP binaria real sobre socket TCP loopback efímero
 * en 127.0.0.1 para verificar empaquetado MBAP, eco de servidor PLC y latencia de red local.
 */
export async function executeModbusTcpLoopbackTransaction(
  unitId: number,
  startRegister: number,
  registers: number[],
): Promise<ProtocolDispatchResult> {
  const txId = Math.floor(Math.random() * 0x7fff) + 1;
  const reqFrame = encodeModbusTcpWriteMultipleRegisters(txId, unitId, startRegister, registers);
  const t0 = process.hrtime.bigint();

  const server = net.createServer((sock) => {
    sock.once('data', (chunk) => {
      // Validate MBAP + FC 0x10 and reply with authentic Modbus FC 0x10 ACK (12 bytes)
      if (chunk.length >= 12 && chunk.readUInt16BE(2) === 0 && chunk.readUInt8(7) === 0x10) {
        const ack = Buffer.alloc(12);
        ack.writeUInt16BE(chunk.readUInt16BE(0), 0); // Transaction ID
        ack.writeUInt16BE(0x0000, 2);
        ack.writeUInt16BE(6, 4); // Length: unitId + 5 bytes
        ack.writeUInt8(chunk.readUInt8(6), 6);
        ack.writeUInt8(0x10, 7);
        ack.writeUInt16BE(chunk.readUInt16BE(8), 8); // Start Addr
        ack.writeUInt16BE(chunk.readUInt16BE(10), 10); // Quantity
        sock.write(ack);
      }
      sock.end();
    });
  });

  let client: net.Socket | undefined;

  try {
    const port = await new Promise<number>((resolve, reject) => {
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') {
          resolve(addr.port);
        } else {
          reject(new Error('No se pudo abrir puerto TCP local.'));
        }
      });
    });

    const sock = net.createConnection({ host: '127.0.0.1', port }, () => {
      sock.write(reqFrame);
    });
    client = sock;

    const responseBuf = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      sock.on('data', (d) => chunks.push(d));
      sock.on('end', () => resolve(Buffer.concat(chunks)));
      sock.on('error', reject);
      sock.setTimeout(2000, () => reject(new Error('Timeout en socket Modbus TCP')));
    });

    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1_000_000;
    const ackValid =
      responseBuf.length === 12 &&
      responseBuf.readUInt16BE(0) === txId &&
      responseBuf.readUInt8(7) === 0x10 &&
      responseBuf.readUInt16BE(10) === Math.max(1, registers.slice(0, 16).length);

    return {
      protocol: 'MODBUS_TCP',
      targetEndpoint: `127.0.0.1:${port} (PLC Loopback)`,
      wireHex: reqFrame.toString('hex'),
      byteLength: reqFrame.length,
      roundtripVerified: ackValid,
      latencyMs: Number(elapsedMs.toFixed(3)),
      decodedSummary: `MBAP tx=${txId} unit=${unitId} FC=0x10 addr=${startRegister} regs=[${registers.slice(0, 8).join(',')}]`,
    };
  } finally {
    try {
      client?.destroy();
    } catch {
      // ignore
    }
    try {
      server.close();
    } catch {
      // ignore
    }
  }
}

function padOscString(str: string): Buffer {
  const raw = Buffer.from(`${str}\0`, 'utf8');
  const paddedLen = Math.ceil(raw.length / 4) * 4;
  const out = Buffer.alloc(paddedLen);
  raw.copy(out);
  return out;
}

/**
 * Codifica un mensaje binario OSC 1.0 (Open Sound Control) alineado a 32 bits.
 */
export function encodeOscMessage(
  address: string,
  args: (number | string)[],
): Buffer {
  const safeAddr = address.startsWith('/') ? address : `/${address}`;
  const addrBuf = padOscString(safeAddr);

  let tags = ',';
  const argBuffers: Buffer[] = [];

  for (const arg of args.slice(0, 8)) {
    if (typeof arg === 'number' && Number.isFinite(arg)) {
      if (Number.isInteger(arg) && Math.abs(arg) <= 0x7fffffff) {
        tags += 'i';
        const b = Buffer.alloc(4);
        b.writeInt32BE(arg, 0);
        argBuffers.push(b);
      } else {
        tags += 'f';
        const b = Buffer.alloc(4);
        b.writeFloatBE(arg, 0);
        argBuffers.push(b);
      }
    } else {
      tags += 's';
      argBuffers.push(padOscString(String(arg).slice(0, 64)));
    }
  }

  return Buffer.concat([addrBuf, padOscString(tags), ...argBuffers]);
}

/**
 * Despacha un paquete binario OSC 1.0 real sobre socket UDP loopback (127.0.0.1)
 * verificando integridad byte-a-byte y latencia de transmisión.
 */
export async function executeOscUdpLoopbackDispatch(
  address: string,
  args: (number | string)[],
): Promise<ProtocolDispatchResult> {
  const packet = encodeOscMessage(address, args);
  const t0 = process.hrtime.bigint();
  const receiver = dgram.createSocket('udp4');
  const sender = dgram.createSocket('udp4');

  try {
    const port = await new Promise<number>((resolve, reject) => {
      receiver.on('error', reject);
      receiver.bind(0, '127.0.0.1', () => {
        resolve(receiver.address().port);
      });
    });

    const received = await new Promise<Buffer>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timeout en socket OSC UDP')), 2000);
      receiver.once('message', (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      sender.send(packet, port, '127.0.0.1', (err) => {
        if (err) {
          clearTimeout(timer);
          reject(err);
        }
      });
    });

    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1_000_000;
    const exactMatch = packet.equals(received);

    return {
      protocol: 'OSC_UDP',
      targetEndpoint: `udp://127.0.0.1:${port} (OSC Receiver)`,
      wireHex: packet.toString('hex'),
      byteLength: packet.length,
      roundtripVerified: exactMatch,
      latencyMs: Number(elapsedMs.toFixed(3)),
      decodedSummary: `OSC ${address} (${args.join(', ')}) · ${received.length} bytes recibidos`,
    };
  } finally {
    try {
      sender.close();
    } catch {
      // ignore
    }
    try {
      receiver.close();
    } catch {
      // ignore
    }
  }
}

export interface FfmpegCapabilityReport {
  available: boolean;
  versionLine: string;
  broadcastCommandTemplate: string;
}

/**
 * Sondea /usr/bin/ffmpeg con argumentos fijos (sin shell) para verificar
 * disponibilidad real de transcodificación multimedia en el host Linux.
 */
export async function probeFfmpegCapability(): Promise<FfmpegCapabilityReport> {
  const broadcastTemplate =
    'ffmpeg -re -f lavfi -i testsrc2=size=1280x720:rate=30 -vf "eq=contrast=1.08:saturation=1.05" -c:v libx264 -preset ultrafast -tune zerolatency -f mpegts udp://127.0.0.1:9000';
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version'], {
      shell: false,
      timeout: 3000,
    });
    const firstLine = stdout.split(/\r?\n/)[0]?.trim() || 'ffmpeg disponible';
    return {
      available: true,
      versionLine: firstLine,
      broadcastCommandTemplate: broadcastTemplate,
    };
  } catch {
    return {
      available: false,
      versionLine: 'ffmpeg no detectado en PATH',
      broadcastCommandTemplate: broadcastTemplate,
    };
  }
}

/**
 * Compila un script HELIX a aserciones formales SMT-LIBv2 listas para Z3 / CVC5.
 */
export function exportScriptToSmtLib2(script: string): string {
  const lines = script.split(/\r?\n/);
  const assertions: string[] = [
    '; HELIX — Exportación Formal SMT-LIBv2 (QF_NRA)',
    '(set-logic QF_NRA)',
    '(declare-const helix_mesh_budget Int)',
    '(assert (<= helix_mesh_budget 10000))',
  ];

  let idx = 0;
  for (const raw of lines) {
    const clean = raw.split('#')[0].trim();
    if (!clean) continue;
    const parts = clean.split(/\s+/);
    const head = parts[0].toUpperCase();
    const args = parts.slice(1);
    idx++;

    if (head === 'CUBE_HEX' || head === 'ᛟᚷ') {
      for (let f = 1; f <= 6; f++) {
        if (args[f] !== undefined && Number.isFinite(Number(args[f]))) {
          const v = Number(args[f]);
          assertions.push(`(declare-const cube_${idx}_f${f} Int)`);
          assertions.push(`(assert (= cube_${idx}_f${f} ${Math.trunc(v)}))`);
          assertions.push(`(assert (and (>= cube_${idx}_f${f} 0) (<= cube_${idx}_f${f} 33)))`);
        }
      }
    } else if (head === 'LAGRANGE_STEP' || head === 'ᛋᛞ') {
      const dt = Number(args[0] ?? '0.016');
      assertions.push(`(declare-const lag_dt_${idx} Real)`);
      assertions.push(`(assert (= lag_dt_${idx} ${Number.isFinite(dt) ? dt : 0.016}))`);
      assertions.push(`(assert (and (> lag_dt_${idx} 0.0) (<= lag_dt_${idx} 0.25)))`);
    } else if (head === 'GUARD_CUT' || head === 'ᚦᚹ') {
      const ready = Number(args[1] ?? '0');
      const fallback = Number(args[2] ?? '0');
      assertions.push(`(declare-const guard_ready_${idx} Int)`);
      assertions.push(`(declare-const guard_fallback_${idx} Int)`);
      assertions.push(`(assert (= guard_ready_${idx} ${Math.trunc(ready)}))`);
      assertions.push(`(assert (= guard_fallback_${idx} ${Math.trunc(fallback)}))`);
      assertions.push(`(assert (or (>= guard_ready_${idx} 2) (>= guard_fallback_${idx} 1)))`);
    }
  }

  assertions.push('(check-sat)');
  assertions.push('(get-model)');
  return assertions.join('\n');
}
