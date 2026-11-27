import { useAppStore, Trip, TrustedContact, IncidentReport, SavedPlace } from '../store/use-app-store';
import { isDateOnly } from './validation';

type State = ReturnType<typeof useAppStore.getState>;
export type BackupData = Pick<State, 'userProfile' | 'trips' | 'trustedContacts' | 'incidentReports' | 'savedPlaces' | 'sosSettings' | 'language' | 'theme'>;
export type CloudBackup = { revision: number; data: unknown; updated_at: string | null };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: Record<string, unknown>, keys: string[]) => keys.every(key => typeof value[key] === 'string');
const list = <T>(value: unknown, valid: (entry: unknown) => boolean): value is T[] => Array.isArray(value) && value.every(valid);

function matches(value: unknown, shape: unknown): boolean {
  if (Array.isArray(shape)) return Array.isArray(value) && value.every(entry => shape.length === 0 || matches(entry, shape[0]));
  if (object(shape)) return object(value) && Object.keys(shape).every(key => matches(value[key], shape[key]));
  return typeof value === typeof shape;
}
function validContact(value: unknown): boolean { return object(value) && strings(value, ['id', 'name', 'phone']); }
function validTrip(value: unknown): boolean {
  return object(value) && strings(value, ['id', 'city', 'startDate', 'endDate']) && isDateOnly(value.startDate as string) && isDateOnly(value.endDate as string) && (value.endDate as string) >= (value.startDate as string) && ['low', 'medium', 'high', 'unknown'].includes(String(value.riskLevel)) && list(value.checklist, entry => object(entry) && strings(entry, ['id', 'task']) && typeof entry.completed === 'boolean');
}
function validReport(value: unknown): boolean {
  return object(value) && strings(value, ['id', 'category', 'location', 'description', 'timestamp']) && ['theft', 'harassment', 'danger', 'unsafe-feeling', 'other'].includes(String(value.category)) && Number.isFinite(Date.parse(String(value.timestamp))) && (value.status === undefined || ['local', 'pending'].includes(String(value.status)));
}

export function snapshot(): BackupData {
  const { userProfile, trips, trustedContacts, incidentReports, savedPlaces, sosSettings, language, theme } = useAppStore.getState();
  return { userProfile, trips, trustedContacts, incidentReports, savedPlaces, sosSettings, language, theme };
}

export function parseBackup(value: unknown): BackupData {
  const initial = useAppStore.getInitialState();
  if (!object(value) || !matches(value.userProfile, initial.userProfile) || !matches(value.sosSettings, initial.sosSettings) ||
      !list<Trip>(value.trips, validTrip) || !list<TrustedContact>(value.trustedContacts, validContact) ||
      !list<IncidentReport>(value.incidentReports, validReport) || !list<SavedPlace>(value.savedPlaces, entry => object(entry) && strings(entry, ['id', 'name', 'location'])) ||
      !['light', 'dark'].includes(String(value.theme)) || !['en', 'hi', 'es', 'fr', 'ar'].includes(String(value.language))) {
    throw new Error('This backup has an unsupported format. Your current device data has not been changed.');
  }
  return {
    userProfile: value.userProfile as BackupData['userProfile'], sosSettings: value.sosSettings as BackupData['sosSettings'],
    trips: value.trips, trustedContacts: value.trustedContacts, incidentReports: value.incidentReports, savedPlaces: value.savedPlaces,
    language: value.language as BackupData['language'], theme: value.theme as BackupData['theme'],
  };
}
