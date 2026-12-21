import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import { useIsFocused } from '@react-navigation/native';
const TaskNavigation = createContext({
  active: false,
  setTask: (_id: string, _active: boolean) => {},
});
export function TaskNavigationProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<Record<string, boolean>>({});
  const setTask = useCallback(
    (id: string, active: boolean) =>
      setTasks((prev) => {
        if (Boolean(prev[id]) === active) return prev;
        const next = { ...prev };
        if (active) next[id] = true;
        else delete next[id];
        return next;
      }),
    [],
  );
  const value = useMemo(
    () => ({ active: Object.values(tasks).some(Boolean), setTask }),
    [tasks, setTask],
  );
  return <TaskNavigation.Provider value={value}>{children}</TaskNavigation.Provider>;
}
export function useTaskNavigation(task = false) {
  const context = useContext(TaskNavigation),
    focused = useIsFocused(),
    id = useId();
  useEffect(() => {
    context.setTask(id, task && focused);
    return () => context.setTask(id, false);
  }, [id, task, focused, context.setTask]);
  return context.active;
}
export function useActiveTask() {
  return useContext(TaskNavigation).active;
}
