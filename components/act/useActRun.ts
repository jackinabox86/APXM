import { useEffect, useRef, useState } from 'react';
import { ActionRunner } from '../../lib/act/runner/action-runner';
import { Logger } from '../../lib/act/runner/logger';
import { setupActGlobals } from '../../lib/act/globals-setup';
import type { LogEntry } from './ActionRunnerPanel';

export interface ActRun {
  entries: LogEntry[];
  status: string;
  /** A run is being prepared or is under way. */
  busy: boolean;
  isRunning: boolean;
  isActReady: boolean;
  /** Starts a preview or a run. Does nothing if the view has been left. */
  start: (begin: (runner: ActionRunner) => Promise<void> | void) => Promise<void>;
  act: () => void;
  skip: () => void;
  cancel: () => void;
}

/**
 * One view's action runner: its log, status and buttons. Leaving the view
 * cancels the run.
 *
 * @param onComplete - Every step was done or skipped
 */
export function useActRun(onComplete: () => void): ActRun {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [status, setStatus] = useState('');
  const [isPreparing, setIsPreparing] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isActReady, setIsActReady] = useState(false);

  const completed = useRef(onComplete);
  completed.current = onComplete;

  const [runner] = useState(() => {
    let nextId = 0;
    return new ActionRunner({
      log: new Logger((tag, content) =>
        setEntries((prev) => [...prev, { id: nextId++, tag, content }])
      ),
      onBufferSplit: () => {},
      onStart: () => setIsRunning(true),
      onEnd: () => {
        setIsRunning(false);
        setIsActReady(false);
      },
      onComplete: () => completed.current(),
      onStatusChanged: setStatus,
      onActReady: () => setIsActReady(true),
      autoConfirm: true,
    });
  });

  // A run still being prepared has not started yet, so the flag keeps it from
  // starting with nobody watching.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    setupActGlobals();
    return () => {
      left.current = true;
      if (runner.isRunning) runner.cancel();
    };
  }, [runner]);

  return {
    entries,
    status,
    busy: isPreparing || isRunning,
    isRunning,
    isActReady,
    start: async (begin) => {
      setEntries([]);
      setStatus('');
      setIsPreparing(true);
      try {
        if (!left.current) await begin(runner);
      } finally {
        setIsPreparing(false);
        // A preview leaves its last status behind; nothing is running to own it.
        if (!runner.isRunning) setStatus('');
        if (left.current && runner.isRunning) runner.cancel();
      }
    },
    act: () => {
      setIsActReady(false);
      runner.act();
    },
    skip: () => {
      setIsActReady(false);
      runner.skip();
    },
    cancel: () => runner.cancel(),
  };
}
