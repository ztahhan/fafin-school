export const schoolTz = () => process.env.SCHOOL_TZ || 'Asia/Damascus';

export function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** التاريخ واليوم والساعة كما يراها من يعيش في منطقة زمنية */
export function localTime(at: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]),
  );
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, day: new Date(`${date}T00:00:00Z`).getUTCDay(), time: `${p.hour}:${p.minute}`, text: `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}` };
}

/** اللحظة الفعلية لتاريخ وساعة محليين. يراعي التوقيت الصيفي إن وُجد */
export function zonedToUtc(date: Date, time: string, tz = schoolTz()) {
  const wall = Date.parse(`${date.toISOString().slice(0, 10)}T${time}:00Z`);
  const offset = (ms: number) => {
    const l = localTime(new Date(ms), tz);
    return Date.parse(`${l.date}T${l.time}:00Z`) - ms;
  };
  const guess = wall - offset(wall);
  return new Date(wall - offset(guess));
}
