// Separate from the offline Worker tests. Only the explicit eval command uses a paid API.
export default {
  test: { include: ['eval/*.live.mjs'], testTimeout: 45_000 },
};
