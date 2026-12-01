const test = require('node:test');
const assert = require('node:assert/strict');
const { runAgentLoop } = require('./solution');

// Builds a stepFn that returns scripted results by step index.
const script = (results) => async (i) => {
  const r = results[i];
  if (r instanceof Error) throw r;
  return r;
};

// Distinct tool call per step so cycle detection never trips.
const work = (i, cost = 1) => ({ tool: 'search', args: { q: `q${i}` }, cost });

test('completes when a step returns done', async () => {
  const res = await runAgentLoop(
    script([work(0), work(1), { done: true, answer: 42, cost: 1 }]),
    { maxSteps: 10, maxCost: 100 }
  );
  assert.deepEqual(res, { status: 'completed', steps: 3, cost: 3, answer: 42 });
});

test('completes on the first step', async () => {
  const res = await runAgentLoop(script([{ done: true, answer: 'hi', cost: 0.5 }]), {
    maxSteps: 1,
    maxCost: 1,
  });
  assert.deepEqual(res, { status: 'completed', steps: 1, cost: 0.5, answer: 'hi' });
});

test('passes the step index to stepFn', async () => {
  const seen = [];
  await runAgentLoop(
    async (i) => {
      seen.push(i);
      return i === 2 ? { done: true, answer: null } : work(i);
    },
    { maxSteps: 10, maxCost: 100 }
  );
  assert.deepEqual(seen, [0, 1, 2]);
});

test('returns error status when stepFn throws', async () => {
  const res = await runAgentLoop(script([work(0, 2), new Error('tool exploded')]), {
    maxSteps: 10,
    maxCost: 100,
  });
  assert.deepEqual(res, {
    status: 'error',
    steps: 2,
    cost: 2,
    answer: null,
    error: 'tool exploded',
  });
});

test('treats missing cost as 0', async () => {
  const res = await runAgentLoop(
    script([{ tool: 'a', args: 1 }, { done: true, answer: 'ok' }]),
    { maxSteps: 5, maxCost: 0 }
  );
  assert.deepEqual(res, { status: 'completed', steps: 2, cost: 0, answer: 'ok' });
});

test('stops with budget status once cost exceeds maxCost', async () => {
  const res = await runAgentLoop(script([work(0, 3), work(1, 3), work(2, 3)]), {
    maxSteps: 10,
    maxCost: 5,
  });
  assert.deepEqual(res, { status: 'budget', steps: 2, cost: 6, answer: null });
});

test('cost exactly equal to maxCost is still within budget', async () => {
  const res = await runAgentLoop(
    script([work(0, 2), { done: true, answer: 'ok', cost: 3 }]),
    { maxSteps: 10, maxCost: 5 }
  );
  assert.equal(res.status, 'completed');
  assert.equal(res.cost, 5);
});

test('budget guard wins over done on the same step', async () => {
  const res = await runAgentLoop(script([{ done: true, answer: 'late', cost: 10 }]), {
    maxSteps: 10,
    maxCost: 5,
  });
  assert.deepEqual(res, { status: 'budget', steps: 1, cost: 10, answer: null });
});

test('detects a cycle on consecutive identical tool calls (default repeatLimit=2)', async () => {
  const same = { tool: 'search', args: { q: 'x' }, cost: 1 };
  const res = await runAgentLoop(script([work(0), same, same, work(3)]), {
    maxSteps: 10,
    maxCost: 100,
  });
  assert.deepEqual(res, { status: 'cycle', steps: 3, cost: 3, answer: null });
});

test('same tool with different args is not a cycle', async () => {
  const res = await runAgentLoop(
    script([work(0), work(1), work(2), { done: true, answer: 'ok' }]),
    { maxSteps: 10, maxCost: 100 }
  );
  assert.equal(res.status, 'completed');
});

test('non-consecutive repeats are not a cycle', async () => {
  const a = { tool: 'a', args: {} };
  const b = { tool: 'b', args: {} };
  const res = await runAgentLoop(script([a, b, a, b, { done: true, answer: 'ok' }]), {
    maxSteps: 10,
    maxCost: 100,
  });
  assert.equal(res.status, 'completed');
});

test('respects a custom repeatLimit', async () => {
  const same = { tool: 'fetch', args: [1, 2] };
  const res = await runAgentLoop(script([same, same, same, same]), {
    maxSteps: 10,
    maxCost: 100,
    repeatLimit: 3,
  });
  assert.deepEqual(res, { status: 'cycle', steps: 3, cost: 0, answer: null });
});

test('stops with max_steps when never done', async () => {
  const res = await runAgentLoop(async (i) => work(i), { maxSteps: 4, maxCost: 100 });
  assert.deepEqual(res, { status: 'max_steps', steps: 4, cost: 4, answer: null });
});

test('maxSteps of 0 never calls stepFn', async () => {
  let called = false;
  const res = await runAgentLoop(
    async () => {
      called = true;
    },
    { maxSteps: 0, maxCost: 100 }
  );
  assert.equal(called, false);
  assert.deepEqual(res, { status: 'max_steps', steps: 0, cost: 0, answer: null });
});

// --- Additional cases ---

test('missing tool information is not treated as a cycle', async () => {
  const res = await runAgentLoop(
    script([{ cost: 1 }, { cost: 1 }, { cost: 1 }, { done: true, answer: 'ok' }]),
    { maxSteps: 10, maxCost: 100 }
  );
  assert.equal(res.status, 'completed');
});

test('a missing-tool step interrupts a repeat streak', async () => {
  const same = { tool: 'search', args: { q: 'x' } };
  const res = await runAgentLoop(
    script([same, same, { cost: 0 }, same, { done: true, answer: 'ok' }]),
    { maxSteps: 10, maxCost: 100, repeatLimit: 3 }
  );
  assert.equal(res.status, 'completed');
});

test('same tool and args with different costs is still a cycle', async () => {
  const res = await runAgentLoop(
    script([
      { tool: 'search', args: { q: 'x' }, cost: 1 },
      { tool: 'search', args: { q: 'x' }, cost: 2 },
    ]),
    { maxSteps: 10, maxCost: 100 }
  );
  assert.deepEqual(res, { status: 'cycle', steps: 2, cost: 3, answer: null });
});

test('different tool with the same args is not a cycle', async () => {
  const res = await runAgentLoop(
    script([
      { tool: 'search', args: { q: 'x' } },
      { tool: 'fetch', args: { q: 'x' } },
      { done: true, answer: 'ok' },
    ]),
    { maxSteps: 10, maxCost: 100 }
  );
  assert.equal(res.status, 'completed');
});

test('a different call resets the repeat counter', async () => {
  const a = { tool: 'a', args: {} };
  const b = { tool: 'b', args: {} };
  const res = await runAgentLoop(script([a, a, b, a, a, { done: true, answer: 'ok' }]), {
    maxSteps: 10,
    maxCost: 100,
    repeatLimit: 3,
  });
  assert.equal(res.status, 'completed');
});

test('completion takes priority over cycle detection', async () => {
  const same = { tool: 'search', args: { q: 'x' } };
  const res = await runAgentLoop(script([same, { ...same, done: true, answer: 'ok' }]), {
    maxSteps: 10,
    maxCost: 100,
  });
  assert.deepEqual(res, { status: 'completed', steps: 2, cost: 0, answer: 'ok' });
});

test('budget takes priority over cycle detection', async () => {
  const res = await runAgentLoop(
    script([
      { tool: 'search', args: { q: 'x' }, cost: 1 },
      { tool: 'search', args: { q: 'x' }, cost: 10 },
    ]),
    { maxSteps: 10, maxCost: 5 }
  );
  assert.deepEqual(res, { status: 'budget', steps: 2, cost: 11, answer: null });
});

test('error after earlier costs keeps accumulated cost and steps', async () => {
  const res = await runAgentLoop(
    script([work(0, 1.5), work(1, 2.5), new Error('timeout')]),
    { maxSteps: 10, maxCost: 100 }
  );
  assert.deepEqual(res, { status: 'error', steps: 3, cost: 4, answer: null, error: 'timeout' });
});

test('zero-cost steps stay within a zero budget', async () => {
  const res = await runAgentLoop(
    script([work(0, 0), work(1, 0), { done: true, answer: 'free', cost: 0 }]),
    { maxSteps: 10, maxCost: 0 }
  );
  assert.deepEqual(res, { status: 'completed', steps: 3, cost: 0, answer: 'free' });
});

test('max_steps reached mid-streak, before repeatLimit', async () => {
  const same = { tool: 'search', args: { q: 'x' } };
  const res = await runAgentLoop(script([same, same, same]), {
    maxSteps: 2,
    maxCost: 100,
    repeatLimit: 3,
  });
  assert.deepEqual(res, { status: 'max_steps', steps: 2, cost: 0, answer: null });
});

test('detects consecutive cycle even when arg key order differs', async () => {
  const res = await runAgentLoop(
    script([
      { tool: 'search', args: { q: 'x', limit: 5, opts: { a: 1, b: 2 } } },
      { tool: 'search', args: { opts: { b: 2, a: 1 }, limit: 5, q: 'x' } },
      { done: true, answer: 'ok' },
    ]),
    { maxSteps: 10, maxCost: 100 }
  );
  assert.deepEqual(res, { status: 'cycle', steps: 2, cost: 0, answer: null });
});
