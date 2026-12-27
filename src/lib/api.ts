const configuredURL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

// Local HTTP is only available to development builds.
export const API_URL = __DEV__ || /^https:\/\/[^/@?#]+$/i.test(configuredURL) ? configuredURL : '';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function apiRequest<T>(path: string, options: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  if (!API_URL) throw new Error('Cloud features are not configured. Set EXPO_PUBLIC_API_URL and restart Expo. Your local data is still available.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}) },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const message = typeof data?.detail === 'string' ? data.detail : 'The server could not complete the request. Please try again.';
      throw new ApiError(message, response.status);
    }
    if (data === null) throw new Error('Invalid server response');
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new Error('The server response could not be confirmed. Check your connection and refresh the status before retrying.');
  } finally { clearTimeout(timeout); }
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
