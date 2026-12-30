import { env, fetchMock, SELF } from 'cloudflare:test';
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { buildSystemPrompt } from '../src/prompt';

function sse(events: object[]): string {
	return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
}

/** A minimal OpenAI Responses API stream that emits the given text deltas. */
function openAIStream(...deltas: string[]): string {
	const usage = { input_tokens: 10, output_tokens: 5, total_tokens: 15 };
	const message = { type: 'message', id: 'msg_1', role: 'assistant', content: [] };
	return sse([
		{ type: 'response.created', response: { id: 'resp_1', created_at: 0, model: 'gpt-6.1-terra' } },
		{ type: 'response.output_item.added', output_index: 0, item: message },
		...deltas.map((delta) => ({ type: 'response.output_text.delta', item_id: 'msg_1', output_index: 0, content_index: 0, delta })),
		{ type: 'response.output_item.done', output_index: 0, item: message },
		{ type: 'response.completed', response: { id: 'resp_1', usage } },
	]);
}

function mockOpenAI(status: number, reply: string, contentType = 'text/event-stream') {
	const captured: { body: any } = { body: null };
	fetchMock
		.get('https://api.openai.com')
		.intercept({
			path: '/v1/responses',
			method: 'POST',
			body: (b: string) => {
				captured.body = JSON.parse(b);
				return true;
			},
		})
		.reply(status, reply, { headers: { 'Content-Type': contentType } });
	return captured;
}

function postChat(body: unknown) {
	return SELF.fetch('https://example.com/chat', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	});
}

describe('Worker /chat API', () => {
	beforeAll(() => {
		fetchMock.activate();
		fetchMock.disableNetConnect();
	});

	afterEach(() => fetchMock.assertNoPendingInterceptors());

	beforeEach(async () => {
		await env.R2.put(env.CONTEXT_KEY, JSON.stringify({
			website: { bio: 'Diego Giorgini is a software engineer.', unused: null },
			posts: [{ title: 'Rivolo update!', snippet: 'Published 21 Jun 2026' }, {}],
		}, null, 2));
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

	it('sends the prompt alias, context and settings to OpenAI and streams text deltas', async () => {
		const request = mockOpenAI(200, openAIStream('Diego is ', 'an engineer.'));

		const res = await postChat({ prompt: 'Who is Diego?', max_tokens: 999999 });

		expect(res.status).toBe(200);
		expect(res.headers.get('Content-Type')).toContain('text/event-stream');
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
		expect(await res.text()).toBe('data: {"text":"Diego is "}\n\ndata: {"text":"an engineer."}\n\ndata: [DONE]\n\n');

		const body = request.body;
		expect(body.model).toBe('gpt-6.1-terra');
		expect(body.model).toBe(env.MODEL);
		expect(body.stream).toBe(true);
		expect(body.store).toBe(false);
		expect(body.reasoning).toEqual({ effort: 'low' });
		expect(body.max_output_tokens).toBe(env.MAX_OUTPUT_TOKENS);
		expect(body).not.toHaveProperty('temperature');
		const input = JSON.stringify(body.input);
		expect(input).toContain('AskTheBio');
		expect(env.CONTEXT_KEY).toMatch(/extraction\.json$/);
		expect(body.input[0].content).toContain(JSON.stringify({
			website: { bio: 'Diego Giorgini is a software engineer.' },
			posts: [{ title: 'Rivolo update!', snippet: 'Published 21 Jun 2026' }],
		}));
		expect(input).toContain('Who is Diego?');
	});

	it.each([null, '{invalid', '{}'])('rejects unavailable bio %j before calling OpenAI', async (bio) => {
		if (bio === null) await env.R2.delete(env.CONTEXT_KEY);
		else await env.R2.put(env.CONTEXT_KEY, bio);
		const res = await postChat({ prompt: 'Who is Diego?' });
		expect(res.status).toBe(503);
		expect(await res.json()).toEqual({ error: 'upstream_unavailable' });
	});

	it('sends multi-turn history to OpenAI in order', async () => {
		const request = mockOpenAI(200, openAIStream('Turn 2 answer.'));

		const res = await postChat({
			messages: [
				{ role: 'user', content: 'Who is Diego?' },
				{ role: 'assistant', content: 'Diego is an engineer.' },
				{ role: 'user', content: 'What does he do?' },
			],
		});

		expect(await res.text()).toContain('Turn 2 answer.');
		expect(request.body.input.slice(1)).toEqual([
			{ role: 'user', content: [{ type: 'input_text', text: 'Who is Diego?' }] },
			{ role: 'assistant', content: 'Diego is an engineer.' },
			{ role: 'user', content: [{ type: 'input_text', text: 'What does he do?' }] },
		]);
	});

	it('returns 502 without leaking provider details when OpenAI rejects the request', async () => {
		mockOpenAI(402, JSON.stringify({ error: { message: 'Your credits are depleted', type: 'billing', code: 'billing' } }), 'application/json');

		const res = await postChat({ prompt: 'Who is Diego?' });

		expect(res.status).toBe(502);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
		expect(await res.json()).toEqual({ error: 'upstream_unavailable' });
	});

	it('reports an error when the OpenAI stream is cut off mid-answer', async () => {
		const complete = openAIStream('Diego is');
		mockOpenAI(200, complete.slice(0, complete.indexOf('data: {"type":"response.output_item.done"')));

		const res = await postChat({ prompt: 'Who is Diego?' });

		expect(await res.text()).toBe('data: {"text":"Diego is"}\n\ndata: {"error":"upstream_unavailable"}\n\ndata: [DONE]\n\n');
	});

	it('returns 502 when OpenAI completes without any text', async () => {
		mockOpenAI(200, openAIStream());

		const res = await postChat({ prompt: 'Who is Diego?' });

		expect(res.status).toBe(502);
		expect(await res.json()).toEqual({ error: 'upstream_unavailable' });
	});

	it('returns 400 empty_prompt on empty body, {}, and { prompt: "" } without calling OpenAI', async () => {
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

	it('returns 400 invalid_messages on invalid messages array without calling OpenAI', async () => {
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
