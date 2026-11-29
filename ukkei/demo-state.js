// A delayed chat reply must not overwrite a newer home saved by another tab.
export function settleChatState(baseline, completed, saved) {
  if (saved && saved !== baseline) {
    try {
      const newer = JSON.parse(saved);
      if (newer.version === 1 && Array.isArray(newer.devices)) {
        return { state: newer, conflict: true };
      }
    } catch {}
  }
  return { state: completed, conflict: false };
}

// Replaying due actions chronologically preserves their intended final state,
// even when they were created in the reverse order before closing the app.
export function overdueSchedules(schedules, now) {
  return schedules
    .filter((s) => s.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

// Calendar-day intent is distinct from merely choosing the next clock time.
export function scheduleDueAt(time, day, now = new Date()) {
  const [hour, minute] = time.split(":").map(Number);
  const due = new Date(now);
  due.setHours(hour, minute, 0, 0);
  if (day === "tomorrow" || due.getTime() <= now.getTime())
    due.setDate(due.getDate() + 1);
  return due.getTime();
}

export function matchesScheduleCancellation(schedule, args, now = new Date()) {
  if (
    schedule.device_id !== args.device_id ||
    (!args.all && schedule.time !== args.time)
  )
    return false;
  if (!args.day) return true;
  const target = new Date(now);
  if (args.day === "tomorrow") target.setDate(target.getDate() + 1);
  return new Date(schedule.dueAt).toDateString() === target.toDateString();
}
