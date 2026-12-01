# Day 01 — Building a Reliable Agent Execution Loop

**Challenge:** [Agent Advent](https://agentlearn.dev/advent)  
**Topic:** Agent Execution Loops, Guardrails, and Cycle Detection  
**Language:** JavaScript

## 1. Problem Statement

Implement an asynchronous agent execution loop that repeatedly invokes a step function until the agent completes or a stopping condition is triggered.

The loop must support five termination conditions:

1. **Error:** Stop immediately if the step function throws an exception.
2. **Budget exceeded:** Stop when cumulative execution cost exceeds the allowed budget.
3. **Completed:** Stop when the agent returns `done: true`.
4. **Cycle detected:** Stop when identical tool calls occur consecutively at the configured threshold.
5. **Maximum steps:** Stop when the maximum number of permitted steps has been executed.

The order of these checks matters because multiple stopping conditions can become true during the same step.

## 2. Key Concepts Learned

### Asynchronous Execution

The agent invokes an asynchronous step function:

```javascript
const res = await stepFn(i);
```

`await` ensures that the current step finishes before the loop processes its result or starts another step.

### Step Counting

JavaScript loop indices start at `0`, but execution counts start at `1`.

- Step index `0` → 1 execution
- Step index `1` → 2 executions
- Step index `2` → 3 executions

A failed step still counts as an attempted execution.

### Error Handling

Using `try/catch` prevents an exception from escaping the agent loop. The loop returns a structured error result containing the number of attempted steps, accumulated cost, and error message.

### Cost Accumulation

Each successful step can contribute to the total execution cost.

```javascript
cost += res.cost ?? 0;
```

The nullish coalescing operator (`??`) defaults to `0` when `res.cost` is `null` or `undefined`.

The budget is exceeded only when:

```javascript
cost > maxCost
```

A cost exactly equal to `maxCost` is still permitted.

### Cycle Detection

An agent may become stuck repeatedly invoking the same tool with identical arguments:

```text
search("cats")
search("cats")
search("cats")
```

Cycle detection requires tracking:

- The previous tool invocation
- The current tool invocation
- The number of consecutive identical invocations

Only the tool name and arguments should determine whether calls are identical. Step cost should not influence this comparison.

For JSON-compatible arguments, a simple comparison key can be created using:

```javascript
JSON.stringify({
  tool: res.tool,
  args: res.args
});
```

**Limitation:** `JSON.stringify()` is sensitive to object property ordering. Equivalent objects with differently ordered properties can produce different strings.

### Consecutive Repetitions

Cycle detection must distinguish consecutive repetitions from repetitions separated by other calls.

```text
A → A → A    Consecutive streak of 3
A → B → A    No consecutive repetition
A → A → B    Streak resets when B appears
```

The first occurrence counts as `1`, and a different call resets the counter to `1`. For `repeatLimit = 2`, two consecutive identical calls trigger cycle detection.

## 3. Implementation Decisions

- Used an asynchronous `for` loop to execute steps sequentially.
- Used `try/catch` to convert exceptions into structured error results.
- Accumulated cost before checking completion.
- Returned immediately when a stopping condition was met.
- Used `JSON.stringify()` to compare tool calls.
- Used a counter to track consecutive identical calls.
- Used `maxSteps` to prevent unbounded execution.

### Guard Priority

```text
Execute step
    |
    v
Did it throw? ------ Yes ---> ERROR
    |
    No
    v
Accumulate cost
    |
    v
Budget exceeded? --- Yes ---> BUDGET
    |
    No
    v
Done? -------------- Yes ---> COMPLETED
    |
    No
    v
Cycle detected? ---- Yes ---> CYCLE
    |
    No
    v
Continue or stop at MAX_STEPS
```

## 4. Mistakes and Debugging Lessons

### Mixing Python and JavaScript Syntax

Initially wrote Python-style conditions:

```python
if cost > maxCost:
```

JavaScript requires parentheses and braces:

```javascript
if (cost > maxCost) {
  // ...
}
```

### Using `break` Instead of `return`

A `break` exits the loop but continues executing code after the loop. Using `return` immediately terminates the function with the appropriate status and metadata.

### Comparing Entire Step Responses

Initially serialized the complete response using:

```javascript
JSON.stringify(res);
```

This could incorrectly treat identical tool calls as different when their costs differed. Improved the comparison by serializing only `tool` and `args`.

### Off-by-One Error in Cycle Detection

Initially counted only repetitions after the first call. Corrected the approach so that the first occurrence counts toward the repetition threshold.

### Forgetting to Reset the Repetition Counter

Initially incremented the counter for matching calls without resetting it for different calls. Added a reset to ensure only consecutive repetitions are counted.

## 5. Testing Strategy

Used Node.js's built-in test runner:

```bash
node --test test.js
```

Tests cover:

- Successful completion
- Completion on the first step
- Correct step indices
- Error handling
- Missing and zero-valued costs
- Budget exhaustion
- Budget equality
- Budget priority over completion
- Consecutive cycle detection
- Non-consecutive repeated calls
- Custom repetition thresholds
- Maximum-step termination
- Zero permitted steps

Additional edge cases to verify include missing tool information, interrupted repetition streaks, and stopping-condition priority.

**Test status:** Pending final verification against the expanded test suite and official challenge tests.

## 6. Real-World Applications

**Preventing infinite loops:** An agent should not be allowed to execute indefinitely.

**Controlling operational costs:** Repeated LLM and tool calls consume tokens, compute resources, and API budgets.

**Handling failures gracefully:** Tool failures should produce predictable execution outcomes.

**Detecting unproductive behavior:** Repeated identical tool invocations may indicate that an agent is stuck.

**Observability:** Structured results containing status, steps, and cost help developers understand why an agent stopped.

## 7. Further Improvements to Explore

- Use canonical serialization or deep equality for comparing argument objects.
- Handle tool-less intermediate steps explicitly.
- Add execution timeouts.
- Introduce retry limits and exponential backoff for transient errors.
- Record execution traces for debugging.
- Support cancellation with `AbortController`.
- Distinguish repeated requests from genuinely unproductive cycles.

These are potential production enhancements, not necessarily requirements of the Day 1 challenge.

## 8. Key Takeaway

**A reliable AI agent needs more than the ability to decide what to do next. It also needs clear rules for when to stop.**

This challenge demonstrates how execution limits, cost budgets, exception handling, and cycle detection make agent behavior more predictable, observable, and controllable.

## 9. Reflection

**What I found challenging:**

Implementing cycle detection correctly, especially understanding how to compare tool invocations and count consecutive repetitions.

**What I learned:**

Small implementation details—such as checking `>` versus `>=`, resetting counters, and ordering termination conditions—can significantly change agent behavior.

**What I want to explore next:**

How production agent frameworks implement execution loops, tool-call tracking, retries, and safety guardrails.
