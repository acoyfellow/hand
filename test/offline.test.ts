import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import { ask, isLoopbackUrl, localTransport } from '../src/clef.ts';
import { isOfflineMode, readLocalUrl } from '../src/credentials.ts';

describe('offline localTransport for local clef / clairic', () => {
  test('isLoopbackUrl allows only loopback hosts and rejects remote hosts', () => {
    expect(isLoopbackUrl('http://127.0.0.1:8788/v1/clef')).toBe(true);
    expect(isLoopbackUrl('http://localhost:11434/v1/clef')).toBe(true);
    expect(isLoopbackUrl('http://[::1]:8080/clef')).toBe(true);
    expect(isLoopbackUrl('https://gateway.ai.cloudflare.com/v1/acc/gw')).toBe(false);
    expect(isLoopbackUrl('http://10.0.0.5:8788')).toBe(false);
    expect(isLoopbackUrl('not-a-url')).toBe(false);
  });

  test('localTransport fails closed on non-loopback URLs when offline=true (default)', () => {
    expect(() => localTransport('https://gateway.ai.cloudflare.com/v1/x/y')).toThrow('NON_LOOPBACK_OFFLINE_URL');
    expect(() => localTransport('http://192.168.1.50:8000')).toThrow('NON_LOOPBACK_OFFLINE_URL');
  });

  test('ask() runs end-to-end against a loopback offline clef server with zero cloud credentials', async () => {
    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      async fetch(req) {
        expect(req.headers.get('authorization')).toBeNull();
        expect(req.headers.get('x-hand-model')).toBe('@cf/cloudflare/clef-2');
        return Response.json({
          success: true,
          result: {
            answers: {
              pick: { type: 'choice', choice: 'e1', probabilities: { e1: 0.94, none: 0.06 }, confidence: 0.94 },
            },
            usage: { input_tokens: 42, output_tokens: 4 },
          },
        });
      },
    });
    try {
      const transport = localTransport(`http://127.0.0.1:${server.port}/v1/clef`);
      const res = await Effect.runPromise(
        ask(transport, {
          model: 'clef-2',
          state: { app: 'Safari', elements: ['e1: button "Back"'] },
          questions: {
            pick: { type: 'choice', instructions: 'Pick Back', criteria: { e1: 'Back', none: 'None' } },
          },
        }),
      );
      expect(res.answers.pick.type).toBe('choice');
      if (res.answers.pick.type === 'choice') expect(res.answers.pick.choice).toBe('e1');
    } finally {
      server.stop(true);
    }
  });

  test('isOfflineMode and readLocalUrl parse HAND_OFFLINE and HAND_LOCAL_URL without cloud creds', () => {
    expect(isOfflineMode({ HAND_OFFLINE: '1' })).toBe(true);
    expect(isOfflineMode({ HAND_OFFLINE: 'true' })).toBe(true);
    expect(isOfflineMode({})).toBe(false);
    expect(readLocalUrl({ HAND_LOCAL_URL: 'http://127.0.0.1:8788/v1/clef' })).toBe('http://127.0.0.1:8788/v1/clef');
    expect(readLocalUrl({})).toBeUndefined();
  });
});
