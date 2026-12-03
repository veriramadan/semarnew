import type { DailyCheckInDayView, DailyCheckInView, DailyClaimView } from '../../shared/types.ts';
import type { Env } from './config.ts';
import { HOSTS, lang } from './config.ts';
import { appError } from './errors.ts';
import { asRecord, fetchJson, pick, pickArray, pickNumber, pickString } from './http.ts';
import { getRewardSummary } from './rewards.ts';

function upstreamMessage(value: unknown, fallback: string): string {
  return (
    pickString(value, 'message') ??
    pickString(value, 'error', 'message') ??
    pickString(value, 'msg') ??
    fallback
  );
}

function acceptedStatus(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  return ['0', '1', '00', '200', 'success', 'ok'].includes(String(value).toLowerCase());
}

function dailyRoot(value: unknown): Record<string, unknown> {
  const payload = asRecord(pick(value, 'data') ?? value);
  return asRecord(pick(payload, 'result') ?? payload);
}

function daysFrom(root: Record<string, unknown>): DailyCheckInDayView[] {
  const rows = pickArray(root, 'dailyCheckin');
  const days: DailyCheckInDayView[] = rows.map((raw, index) => {
    const row = asRecord(raw);
    const day = pickNumber(row, 'day') ?? index + 1;
    const points = pickNumber(row, 'smartpoin') ?? 0;
    const checked = Boolean(pickString(row, 'checkinDate')) || row.isConsecutive === true;
    return {
      day,
      points,
      checked,
      current: false,
      rewardName: pickString(row, 'rewardName') ?? pickString(row, 'reward', 'name') ?? null,
    };
  });
  const next = days.find((item) => !item.checked) ?? null;
  for (const item of days) item.current = item === next;
  return days;
}

function normalizeDaily(root: Record<string, unknown>, demo = false): DailyCheckInView {
  const days = daysFrom(root);
  const activeRaw = root.isActive;
  const active = activeRaw !== false && activeRaw !== 0 && activeRaw !== '0';
  const claimedToday = root.isCheckin === true;
  const next = days.find((item) => !item.checked) ?? null;
  const message = claimedToday
    ? (pickString(root, 'alreadyCheckInLabel') ?? 'Kamu sudah check-in hari ini.')
    : (pickString(root, 'description') ?? 'Belum check-in hari ini.');
  return {
    canClaim: active && !claimedToday && next !== null,
    claimedToday,
    active,
    day: next?.day ?? null,
    nextPoints: next?.points ?? null,
    message,
    days,
    demo,
  };
}

export async function getDailyCheckIn(env: Env, session: string): Promise<DailyCheckInView> {
  const res = await fetchJson(`${HOSTS.engine}/v3/treasurehunt/check-in`, env, {
    headers: {
      Authorization: `Bearer ${session}`,
      sessionId: session,
      'Accept-Language': lang(env),
    },
  });
  if (!res.ok) throw appError(502, 'DAILY_HTTP', upstreamMessage(res.json, `HTTP ${res.status} dari check-in.`));
  const status = pick(res.json, 'status');
  if (!acceptedStatus(status)) {
    throw appError(502, 'DAILY_REJECTED', upstreamMessage(res.json, 'Check-in tidak bisa dimuat.'));
  }
  return normalizeDaily(dailyRoot(res.json));
}

export async function claimDailyCheckIn(env: Env, session: string): Promise<DailyClaimView> {
  const before = await getDailyCheckIn(env, session);
  if (!before.canClaim) throw appError(409, 'DAILY_NOT_AVAILABLE', before.message);
  const res = await fetchJson(`${HOSTS.engine}/v3/treasurehunt/check-in`, env, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session}`,
      sessionId: session,
      'Accept-Language': lang(env),
    },
  });
  const status = pick(res.json, 'status');
  const code = pick(res.json, 'code');
  if (!res.ok || !acceptedStatus(status) || !acceptedStatus(code)) {
    throw appError(409, 'DAILY_REJECTED', upstreamMessage(res.json, 'Check-in gagal. Coba lagi.'));
  }
  const daily = await getDailyCheckIn(env, session).catch(() => {
    const days = before.days.map((item) => ({ ...item, checked: item.day === before.day ? true : item.checked, current: false }));
    const next = days.find((item) => !item.checked) ?? null;
    for (const item of days) item.current = item === next;
    return {
      ...before,
      canClaim: false,
      claimedToday: true,
      day: next?.day ?? null,
      nextPoints: next?.points ?? null,
      message: 'Kamu sudah check-in hari ini.',
      days,
    } satisfies DailyCheckInView;
  });
  const pointsAwarded = before.nextPoints;
  const summary = await getRewardSummary(env, session).catch(() => null);
  const responseMessage = upstreamMessage(res.json, '');
  const message =
    responseMessage && !/success|sukses/i.test(responseMessage)
      ? responseMessage
      : pointsAwarded !== null
        ? `Check-in berhasil. +${pointsAwarded} poin.`
        : 'Check-in berhasil.';
  return {
    success: true,
    message,
    pointsAwarded,
    pointsRemaining: summary?.points ?? null,
    pointsRemainingLabel: summary?.pointsLabel ?? null,
    daily,
    demo: false,
  };
}

const DEMO_POINTS = [50, 75, 100, 125, 150, 175, 200];

export function demoDailyCheckIn(claimed = false): DailyCheckInView {
  const day = claimed ? 2 : 1;
  const days: DailyCheckInDayView[] = DEMO_POINTS.map((points, index) => ({
    day: index + 1,
    points,
    checked: claimed ? index === 0 : false,
    current: (index + 1) === day,
    rewardName: index === 6 ? '1GB' : null,
  }));
  return {
    canClaim: !claimed,
    claimedToday: claimed,
    active: true,
    day,
    nextPoints: DEMO_POINTS[day - 1] ?? null,
    message: claimed
      ? 'Kamu sudah check-in hari ini. Buka halaman Rewards besok lagi, ya!'
      : 'Belum check-in hari ini. Check-in sekarang!',
    days,
    demo: true,
  };
}

export function demoClaimDaily(): DailyClaimView {
  const daily = demoDailyCheckIn(true);
  return {
    success: true,
    message: 'Check-in berhasil. +50 poin.',
    pointsAwarded: 50,
    pointsRemaining: 400,
    pointsRemainingLabel: '400 poin',
    daily,
    demo: true,
  };
}
