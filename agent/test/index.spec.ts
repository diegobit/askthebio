import { env, fetchMock, SELF } from 'cloudflare:test';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { buildSystemPrompt } from '../src/prompt';

describe('Worker /chat API', () => {
	beforeAll(() => {
		fetchMock.activate();
		fetchMock.disableNetConnect();
	});

	beforeEach(async () => {
		await env.R2.put(env.CONTEXT_KEY, '# Diego Giorgini\nDiego Giorgini is a software engineer.');
	});

	it('responds with 204 and CORS headers on OPTIONS /chat', async () => {
		const res = await SELF.fetch('https://example.com/chat', { method: 'OPTIONS' });
		expect(res.status).toBe(204);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
		expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
		expect(res.headers.get('Access-Control-Allow-Methods')).toContain('OPTIONS');
	});

	it('responds with 405 on GET /chat', async () => {
		const res = await SELF.fetch('https://example.com/chat', { method: 'GET' });
		expect(res.status).toBe(405);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
	});

	it('responds with 404 on non-/chat paths', async () => {
		const res = await SELF.fetch('https://example.com/nope', { method: 'GET' });
		expect(res.status).toBe(404);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
	});

	it('handles POST /chat with prompt alias and streams Gemini response', async () => {
		let capturedPath = '';
		let capturedBody: any = null;

		fetchMock
			.get('https://generativelanguage.googleapis.com')
			.intercept({
				path: (p: string) => {
					capturedPath = p;
					return true;
				},
				method: 'POST',
				body: (b: string) => {
					capturedBody = JSON.parse(b);
					return true;
				},
			})
			.reply(200, 'data: {"candidates":[{"content":{"parts":[{"text":"Diego is an engineer."}]}}]}\n\n', {
				headers: { 'Content-Type': 'text/event-stream' },
			});

		const res = await SELF.fetch('https://example.com/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ prompt: 'Who is Diego?' }),
		});

		expect(res.status).toBe(200);
		expect(res.headers.get('Content-Type')).toContain('text/event-stream');
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
		const text = await res.text();
		expect(text).toContain('Diego is an engineer.');

		expect(capturedPath).toContain('models/gemini-3.8-flash');
		expect(capturedPath).toContain(env.GEMINI_MODEL);
		expect(capturedBody.contents[0].role).toBe('user');
		expect(capturedBody.contents[0].parts[0].text).toBe('Who is Diego?');
		expect(capturedBody.systemInstruction.role).toBe('system');
		expect(capturedBody.systemInstruction.parts[0].text).toContain('AskTheBio');
		expect(capturedBody.systemInstruction.parts[0].text).toContain('Diego Giorgini is a software engineer.');
	});

	it('handles multi-turn POST /chat and sends user, model, user contents to Gemini', async () => {
		let capturedBody: any = null;

		fetchMock
			.get('https://generativelanguage.googleapis.com')
			.intercept({
				path: () => true,
				method: 'POST',
				body: (b: string) => {
					capturedBody = JSON.parse(b);
					return true;
				},
			})
			.reply(200, 'data: {"candidates":[{"content":{"parts":[{"text":"Turn 2 answer."}]}}]}\n\n', {
				headers: { 'Content-Type': 'text/event-stream' },
			});

		const res = await SELF.fetch('https://example.com/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				messages: [
					{ role: 'user', content: 'Who is Diego?' },
					{ role: 'assistant', content: 'Diego is an engineer.' },
					{ role: 'user', content: 'What does he do?' },
				],
			}),
		});

		expect(res.status).toBe(200);
		const text = await res.text();
		expect(text).toContain('Turn 2 answer.');

		expect(capturedBody.contents).toEqual([
			{ role: 'user', parts: [{ text: 'Who is Diego?' }] },
			{ role: 'model', parts: [{ text: 'Diego is an engineer.' }] },
			{ role: 'user', parts: [{ text: 'What does he do?' }] },
		]);
	});

	it('returns 400 empty_prompt on empty body, {}, and { prompt: "" } without calling Gemini', async () => {
		for (const body of ['', '{}', JSON.stringify({ prompt: '' }), JSON.stringify({ prompt: '   ' })]) {
			const res = await SELF.fetch('https://example.com/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body,
			});

			expect(res.status).toBe(400);
			expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
			const data = (await res.json()) as { error: string };
			expect(data.error).toBe('empty_prompt');
		}
	});

	it('returns 400 invalid_messages on invalid messages array without calling Gemini', async () => {
		const invalidPayloads = [
			{ messages: [{ role: 'assistant', content: 'x' }] },
			{ messages: [{ role: 'user', content: '' }] },
			{ messages: [{ role: 'user', content: '   ' }] },
		];

		for (const payload of invalidPayloads) {
			const res = await SELF.fetch('https://example.com/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
			});

			expect(res.status).toBe(400);
			expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
			const data = (await res.json()) as { error: string };
			expect(data.error).toBe('invalid_messages');
		}
	});

	// Gap: vitest-pool-workers/Miniflare does not mock IP_LIMITER_* bindings from wrangler.toml ratelimits.
	it.skip('returns 429 when rate limited', async () => {
		const res = await SELF.fetch('https://example.com/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
			body: JSON.stringify({ prompt: 'test' }),
		});
		expect(res.status).toBe(429);
		const data = (await res.json()) as { error: string };
		expect(data.error).toBe('rate_limited');
	});
});

describe('buildSystemPrompt', () => {
	it('includes personName, AskTheBio, and context snippet', () => {
		const prompt = buildSystemPrompt('Ada', 'ctx');
		expect(prompt).toContain('Ada');
		expect(prompt).toContain('AskTheBio');
		expect(prompt).toContain('ctx');
	});
});
