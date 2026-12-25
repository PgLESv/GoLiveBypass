import { afterAll, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';

const chamada = vi.hoisted(() => ({ args: [] as string[][], stdin: '' }));
vi.mock('child_process', () => ({
  spawn: vi.fn((_exe: string, args: string[]) => {
    chamada.args.push(args);
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn(),
      stdin: Object.assign(new EventEmitter(), { end: (texto: string) => { chamada.stdin = texto; } }),
    });
    setTimeout(() => {
      child.stdout.emit('data', Buffer.from('{"success":true}'));
      child.emit('close', 0);
    }, 0);
    return child;
  }),
}));
vi.mock('../electron/proton-runtime', async (original) =>
  (await import('./helpers/confgen-runtime-stub')).stubProtonRuntime(await original<object>()));
import { removeConfgenStub } from './helpers/confgen-runtime-stub';
import { getRecent } from '../electron/logger';
import { loginProton } from '../electron/proton';

afterAll(removeConfgenStub);

describe('segredos do login Proton', () => {
  it('senha, 2FA e token vao pela entrada privada: nem na linha de comando nem no log', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'golive-login-segredos-'));
    try {
      const res = await loginProton(dir, 'conta-teste', 'senha-teste', '123456', 'token-teste');
      // Sem username na resposta, o nome tem de ser texto, nao uma Promise.
      expect(res).toMatchObject({ success: true, username: 'conta-teste' });
      expect(JSON.parse(chamada.stdin)).toEqual({ password: 'senha-teste', twoFactorCode: '123456', humanVerificationToken: 'token-teste' });
      expect(chamada.args[0]).toContain('-stdin-secrets');
      for (const segredo of ['senha-teste', '123456', 'token-teste']) {
        expect(chamada.args.flat().join(' ')).not.toContain(segredo);
        expect(getRecent()).not.toContain(segredo);
      }
      expect(getRecent()).toContain('confgen.complete');
      expect(getRecent()).not.toContain('conta-teste');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
