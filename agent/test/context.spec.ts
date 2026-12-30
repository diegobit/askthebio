import { describe, expect, it } from 'vitest';
import { prepareContext } from '../src/context';

describe('prepareContext', () => {
	it('keeps facts, source URLs, order and meaningful falsy values at every depth', () => {
		const post = { title: 'Rivolo 💧', url: 'https://example.org/post', snippet: 'First line\n  second line' };
		const bio = {
			website: { posts: [null, post, { optional: [] }, { stars: 0, archived: false, note: '' }] },
			empty: { nested: [{ missing: null }, '', []] },
			personal: '{"name": "Diego"}',
		};
		const expected = { website: { posts: [post, { stars: 0, archived: false }] }, personal: bio.personal };
		const compact = JSON.stringify(expected);
		const source = JSON.stringify(bio, null, 2);
		expect(prepareContext('bio.json', source, compact.length)).toBe(compact);
		expect(() => prepareContext('bio.json', source, compact.length - 1)).toThrow(/limit/);
	});

	it.each(['[]', 'null', '"text"', '{"missing":[null,{}]}'])('rejects unusable JSON %s', (text) => {
		expect(() => prepareContext('bio.json', text, 500)).toThrow();
	});

	it('still supports an explicitly configured Markdown bio', () => {
		expect(prepareContext('bio.md', '# Diego', 7)).toBe('# Diego');
	});
});
