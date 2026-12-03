export function formatRp(value: number): string {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

export function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function normalizeMdn(input: string): string {
  let value = input.trim().replace(/[\s\-()]/g, '');
  if (value.startsWith('+')) value = value.slice(1);
  if (value.startsWith('088') || value.startsWith('88')) value = `6288${value.replace(/^0?88/, '')}`;
  return value;
}

export function formatMdn(mdn: string | null): string {
  if (!mdn) return '—';
  const digits = mdn.replace(/\D/g, '');
  if (!digits.startsWith('62') || digits.length < 10) return mdn;
  const rest = digits.slice(2);
  return `+62 ${[rest.slice(0, 3), rest.slice(3, 7), rest.slice(7)].filter(Boolean).join('-')}`;
}

export function initials(mdn: string | null): string {
  if (!mdn) return 'SF';
  return mdn.slice(-2);
}
