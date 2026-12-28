export type Status = 'scheduled' | 'arrived' | 'cancelled' | 'submitting' | 'submitted' | 'failed' | 'unconfirmed' | 'expired' | 'delivered';
export type Arrival = { id: string; stop: string; deadline: string; alert_after: string; phone: string; status: Status; cab: string; backup_phone: string | null; backup_status: Status | null; acknowledged_at: number | null; latitude: number | null; longitude: number | null };
export type Overview = { arrivals: Arrival[]; sms_configured: boolean; acknowledgement_enabled: boolean; approved_phones?: string[]; worker_ready?: boolean };

export const statusLabels: Record<Status, string> = {
  scheduled: 'Scheduled by server',
  arrived: 'Arrival confirmed by server',
  cancelled: 'Cancelled',
  submitting: 'Alert pending · sending to provider',
  submitted: 'Provider accepted SMS · awaiting delivery receipt',
  delivered: 'Provider reports delivery. Reading is unconfirmed.',
  failed: 'SMS failed. Contact your trusted person directly.',
  unconfirmed: 'SMS acceptance unconfirmed. Contact your trusted person directly.',
  expired: 'Alert expired before sending. Contact your trusted person directly.',
};

export function countdown(item: Pick<Arrival, 'deadline' | 'alert_after'>, now: number) {
  const due = Date.parse(item.deadline);
  const grace = Date.parse(item.alert_after);
  if (now >= grace) return 'Alert time reached. Refresh to check delivery status.';
  const seconds = Math.ceil(((now < due ? due : grace) - now) / 1000);
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return `${now < due ? 'Arrival in' : 'Grace period left'} ${days ? days + 'd ' : ''}${clock}`;
}

export function backupLabel(item: Arrival) {
  if (item.backup_status) return statusLabels[item.backup_status];
  if (item.acknowledged_at) return 'Acknowledged before escalation';
  if (['cancelled', 'arrived', 'expired'].includes(item.status)) return 'No backup sent';
  return 'No backup attempt recorded';
}

export function validateArrival(value: Arrival, id?: string, expected?: Status) {
  if (!value || typeof value.id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(value.id)
    || (id && value.id !== id) || (expected && value.status !== expected)
    || !Object.prototype.hasOwnProperty.call(statusLabels, value.status)
    || (value.backup_status != null && !Object.prototype.hasOwnProperty.call(statusLabels, value.backup_status))
    || (value.acknowledged_at != null && (!Number.isFinite(value.acknowledged_at) || value.acknowledged_at <= 0))
    || typeof value.deadline !== 'string' || typeof value.alert_after !== 'string'
    || Date.parse(value.alert_after) - Date.parse(value.deadline) !== 600_000
    || typeof value.stop !== 'string' || typeof value.phone !== 'string'
    || !Number.isFinite(Date.parse(value.deadline)) || !Number.isFinite(Date.parse(value.alert_after))) {
    throw new Error('The server did not confirm this journey. Refresh before retrying.');
  }
  return value;
}

export function approved(phones: string[] | undefined, number: string) {
  const phone = number.replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(phone) && (Array.isArray(phones) && phones.includes(phone));
}

export function confirmSchedule(saved: Arrival, id: string,
  request: Pick<Arrival, 'stop' | 'deadline' | 'phone' | 'backup_phone' | 'cab' | 'latitude' | 'longitude'>) {
  validateArrival(saved, id, 'scheduled');
  if (saved.phone !== request.phone || saved.backup_phone !== request.backup_phone
    || saved.stop !== request.stop.trim().replace(/\s+/g, ' ') || saved.cab !== request.cab
    || saved.latitude !== request.latitude || saved.longitude !== request.longitude
    || Date.parse(saved.deadline) !== Date.parse(request.deadline)) {
    throw new Error('The server returned different journey details. Check the schedule before retrying.');
  }
}
