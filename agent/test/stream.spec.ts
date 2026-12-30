import { describe, it, expect, vi } from 'vitest';
import { createAnswerStream } from '../src/stream';

async function* parts(...items: any[]): AsyncGenerator<any> {
	for (const item of items) yield item;
}

const connected = new AbortController().signal;
const text = (value: string) => ({ type: 'text-delta', id: '1', text: value });

describe('createAnswerStream', () => {
	it('sends text only, skips reasoning and resolves with the full answer', async () => {
		const { stream, finished } = await createAnswerStream(
			parts({ type: 'start' }, { type: 'reasoning-delta', id: '0', text: 'hmm' }, text('Hel'), text('lo')),
			connected,
		);

		expect(await new Response(stream).text()).toBe('data: {"text":"Hel"}\n\ndata: {"text":"lo"}\n\ndata: [DONE]\n\n');
		expect(await finished).toBe('Hello');
	});

	it('rejects when the model fails before the first token', async () => {
		await expect(createAnswerStream(parts({ type: 'error', error: new Error('no credit') }), connected)).rejects.toThrow('no credit');
	});

	it('reports a mid-answer failure without leaking its message', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { stream, finished } = await createAnswerStream(parts(text('Partial'), { type: 'error', error: new Error('secret detail') }), connected);

		expect(await new Response(stream).text()).toBe(
			'data: {"text":"Partial"}\n\ndata: {"error":"upstream_unavailable"}\n\ndata: [DONE]\n\n',
		);
		expect(await finished).toBe('Partial');
		log.mockRestore();
	});

	it('stops reading from the model and keeps the partial answer when the client disconnects', async () => {
		let produced = 0;
		async function* endless(): AsyncGenerator<any> {
			while (true) {
				produced++;
				yield text('x');
			}
		}
		const { stream, finished } = await createAnswerStream(endless(), connected);

		const reader = stream.getReader();
		await reader.read();
		await reader.cancel();

		expect(await finished).toMatch(/^x+$/);
		expect(produced).toBeLessThan(5);
	});

	it('settles with the partial answer when the client leaves while the model is stalled', async () => {
		const client = new AbortController();
		let isStalled = false;
		async function* stalled(): AsyncGenerator<any> {
			yield text('Partial');
			isStalled = true;
			await new Promise((resolve) => client.signal.addEventListener('abort', resolve));
			yield { type: 'abort' };
		}
		const { stream, finished } = await createAnswerStream(stalled(), client.signal);
		await stream.getReader().read();
		await vi.waitFor(() => expect(isStalled).toBe(true));

		client.abort();

		expect(await finished).toBe('Partial');
	});
});
