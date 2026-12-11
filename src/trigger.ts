const REQUEST_TIMEOUT_MS = 30_000;
const MAX_ERROR_BODY_LENGTH = 500;

export interface LeapworkTriggerResponse {
  status: 'success';
  message?: string;
  ownerAssetType?: string;
  ownerAssetId?: number | null;
  ownerAssetName?: string | null;
  triggerRegistrationId?: number | null;
  triggerRunLogId?: number | null;
  runId?: string | null;
  agentTaskId?: string | null;
}

export interface TriggerHttpResponse {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}

export type TriggerFetch = (
  url: string,
  init: RequestInit,
) => Promise<TriggerHttpResponse>;

export interface TriggerOptions {
  fetchImpl?: TriggerFetch;
  timeoutMs?: number;
}

export function redact(text: unknown, secret: string): string {
  const value = text == null ? '' : String(text);
  if (!secret) {
    return value;
  }
  return value.split(secret).join('***');
}

function excerpt(text: string): string {
  if (!text) {
    return '';
  }
  if (text.length <= MAX_ERROR_BODY_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_ERROR_BODY_LENGTH)}...`;
}

export function validateTriggerUrl(triggerUrl: string): string {
  if (typeof triggerUrl !== 'string' || triggerUrl.trim() === '') {
    throw new Error('trigger-url is required.');
  }

  let parsed: URL;
  try {
    parsed = new URL(triggerUrl);
  } catch {
    throw new Error('trigger-url is not a valid URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('trigger-url must use HTTPS.');
  }

  return parsed.href;
}

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) {
    return false;
  }
  return error.name === 'TimeoutError' || error.name === 'AbortError';
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * POST to a Leapwork Play trigger URL. No request body is sent.
 * fetchImpl is injectable so tests never call a real endpoint.
 */
export async function triggerRunlist(
  triggerUrl: string,
  triggerSecret: string,
  options: TriggerOptions = {},
): Promise<LeapworkTriggerResponse> {
  const fetchImpl: TriggerFetch = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const url = validateTriggerUrl(triggerUrl);

  if (typeof triggerSecret !== 'string' || triggerSecret.length === 0) {
    throw new Error('trigger-secret is required.');
  }

  let response: TriggerHttpResponse;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'x-trigger-secret': triggerSecret,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error: unknown) {
    if (isTimeoutError(error)) {
      throw new Error(`Leapwork trigger request timed out after ${timeoutMs / 1000} seconds.`);
    }
    const detail = redact(errorText(error, 'Unknown network error'), triggerSecret);
    throw new Error(`Failed to reach the Leapwork trigger URL: ${detail}`);
  }

  let rawBody = '';
  try {
    rawBody = await response.text();
  } catch (error: unknown) {
    const detail = redact(errorText(error, 'could not read the response body'), triggerSecret);
    throw new Error(`Leapwork trigger response could not be read: ${detail}`);
  }

  const safeExcerpt = excerpt(redact(rawBody, triggerSecret));

  if (!response.ok) {
    const detail = safeExcerpt ? ` Response: ${safeExcerpt}` : '';
    throw new Error(`Leapwork trigger failed with HTTP ${response.status}.${detail}`);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody) as unknown;
  } catch {
    const detail = safeExcerpt ? ` Response: ${safeExcerpt}` : '';
    throw new Error(`Leapwork trigger returned invalid JSON.${detail}`);
  }

  if (!isRecord(body) || body.status !== 'success') {
    const apiMessage = isRecord(body) && typeof body.message === 'string'
      ? redact(body.message, triggerSecret)
      : 'the response status was not success';
    throw new Error(`Leapwork trigger was not successful: ${apiMessage}`);
  }

  return body as unknown as LeapworkTriggerResponse;
}

export { REQUEST_TIMEOUT_MS };
