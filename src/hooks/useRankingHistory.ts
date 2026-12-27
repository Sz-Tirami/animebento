import { useCallback, useReducer } from 'react';

export const DEFAULT_MAX_RANKING_HISTORY = 50;

export interface RankingHistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export interface UseRankingHistoryOptions {
  /** 最大保留的历史步数上限，默认 50 */
  maxSteps?: number;
}

export interface UseRankingHistoryResult<T> {
  past: T[];
  present: T;
  future: T[];
  push: (next: T | ((prev: T) => T)) => void;
  undo: () => void;
  redo: () => void;
  reset: (next: T) => void;
  canUndo: boolean;
  canRedo: boolean;
}

type HistoryAction<T> =
  | { type: 'PUSH'; next: T | ((prev: T) => T); maxSteps: number }
  | { type: 'UNDO'; maxSteps: number }
  | { type: 'REDO'; maxSteps: number }
  | { type: 'RESET'; next: T };

function clampMaxSteps(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_MAX_RANKING_HISTORY;
  }
  return Math.max(1, Math.floor(value));
}

function trimPast<T>(past: T[], maxSteps: number): T[] {
  if (past.length <= maxSteps) return past;
  return past.slice(past.length - maxSteps);
}

function historyReducer<T>(
  state: RankingHistoryState<T>,
  action: HistoryAction<T>,
): RankingHistoryState<T> {
  switch (action.type) {
    case 'PUSH': {
      const nextPresent =
        typeof action.next === 'function'
          ? (action.next as (prev: T) => T)(state.present)
          : action.next;

      if (Object.is(nextPresent, state.present)) {
        return state;
      }

      const nextPast = trimPast([...state.past, state.present], action.maxSteps);
      return {
        past: nextPast,
        present: nextPresent,
        future: [],
      };
    }
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      const nextFuture = [state.present, ...state.future].slice(0, action.maxSteps);
      return {
        past: nextPast,
        present: previous,
        future: nextFuture,
      };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const nextFuture = state.future.slice(1);
      const nextPast = trimPast([...state.past, state.present], action.maxSteps);
      return {
        past: nextPast,
        present: next,
        future: nextFuture,
      };
    }
    case 'RESET':
      return {
        past: [],
        present: action.next,
        future: [],
      };
    default:
      return state;
  }
}

/**
 * 排行板编辑历史栈 Hook（past / present / future），默认上限 50 步。
 */
export function useRankingHistory<T>(
  initialState: T | (() => T),
  options: UseRankingHistoryOptions = {},
): UseRankingHistoryResult<T> {
  const maxSteps = clampMaxSteps(options.maxSteps);

  const [history, dispatch] = useReducer(
    historyReducer<T>,
    initialState,
    (init): RankingHistoryState<T> => ({
      past: [],
      present: typeof init === 'function' ? (init as () => T)() : init,
      future: [],
    }),
  );

  const push = useCallback(
    (next: T | ((prev: T) => T)) => {
      dispatch({ type: 'PUSH', next, maxSteps });
    },
    [maxSteps],
  );

  const undo = useCallback(() => {
    dispatch({ type: 'UNDO', maxSteps });
  }, [maxSteps]);

  const redo = useCallback(() => {
    dispatch({ type: 'REDO', maxSteps });
  }, [maxSteps]);

  const reset = useCallback((next: T) => {
    dispatch({ type: 'RESET', next });
  }, []);

  return {
    past: history.past,
    present: history.present,
    future: history.future,
    push,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
