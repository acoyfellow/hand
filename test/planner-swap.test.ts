import { describe, expect, test } from 'bun:test';
import { DEFAULT_PLANNER_MODEL, listPlannerModels, resolvePlannerModel } from '../src/llm.ts';

describe('swappable planner model feature (HAND_PLANNER)', () => {
  test('defaults to deepseek-v4.1-flash (off kimi-k2.6)', () => {
    expect(DEFAULT_PLANNER_MODEL).toBe('deepseek-v4.1-flash');
    expect(resolvePlannerModel(undefined, {})).toBe('deepseek-v4.1-flash');
  });

  test('swaps via HAND_PLANNER env var and respects explicit override', () => {
    expect(resolvePlannerModel(undefined, { HAND_PLANNER: 'glm-5.3' })).toBe('glm-5.3');
    expect(resolvePlannerModel('kimi-k3.1-pro', { HAND_PLANNER: 'glm-5.3' })).toBe('kimi-k3.1-pro');
  });

  test('lists registered models and throws clearly on unknown model', () => {
    const models = listPlannerModels();
    expect(models).toContain('deepseek-v4.1-flash');
    expect(models).toContain('glm-5.3');
    expect(() => resolvePlannerModel('not-a-real-model', {})).toThrow('Unknown planner model');
  });
});
