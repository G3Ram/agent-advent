// Day 01: <topic>
// https://agentlearn.dev/advent

// JSON.stringify with object keys sorted (recursively), so {a,b} and {b,a} match.
function stableStringify(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
      : v
  );
}

/**
 * Agent Advent — Day 1
 * Build a reliable agent execution loop.
 *
 * @param {Function} stepFn - Async function called with step index
 * @param {Object} opts - Agent execution options
 * @param {number} opts.maxSteps - Maximum steps allowed
 * @param {number} opts.maxCost - Maximum cumulative cost
 * @param {number} [opts.repeatLimit=2] - Cycle detection threshold
 */
async function runAgentLoop(stepFn, opts) {
  const { maxSteps, maxCost, repeatLimit = 2 } = opts;

  let cost = 0;
  let steps = 0;
  let prevCall = null;
  let currCall = null;
  let repeatCount = 1;

  for (let i = 0; i < maxSteps; i++) {
    let res;
    steps += 1;
    // 1. Error handling — COMPLETED
    try {
      res = await stepFn(i);
    } catch (err) {
      return {
        status: "error",
        steps,
        cost,
        answer: null,
        error: err.message
      };
    }

    // 2. Cost accumulation — COMPLETED
    cost += res.cost ?? 0;

    // 3. Budget guard — YOUR TURN
    if (cost > maxCost) {
      return {
        status: "budget",
        steps,
        cost,
        answer: null
      };
    }

    // 4. Completion guard — YOUR TURN
    if (res.done) {
      return {
        status: "completed",
        steps,
        cost,
        answer: res.answer
      };
    }

    // 5. Cycle detection — NOT STARTED
    // A step without a tool isn't a tool call: it breaks any streak and can't start one.
    if (res.tool == null) {
      currCall = null;
      repeatCount = 1;
      continue;
    }
    prevCall = currCall
    currCall = stableStringify({
        tool: res.tool,
        args: res.args
    })
    if (prevCall == currCall) {
        repeatCount += 1
    } else {
        repeatCount = 1
    }
    if (repeatCount >= repeatLimit) {
        return {
            status: "cycle",
            steps,
            cost,
            answer: null
        };
    }
    
  }

  // 6. Maximum steps reached
  return {
    status: "max_steps",
    steps: maxSteps,
    cost,
    answer: null
  };
}

module.exports = { runAgentLoop };

